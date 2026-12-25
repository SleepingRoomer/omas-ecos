// Changement de créneau ou de groupe fait par un organisateur pour un inscrit d'une journée procédure (onglet Inscrits et créneaux),
// sans autre inscrit en face. Trois temps, appelés par PATCH /participants/:id : vérifier, fermer sa demande d'échange, prévenir.
import { layout, sendMails, mailReady, siteUrl, longDate } from './mail.js';
import { loadWishRules, loadPlace } from './voeux-jp.js';
import { openRequests, logClosed } from './demandes-jp.js';
import { rotation, jpCapacity, jpSlotVisible, slotFull, freeGroup, groupError } from '../public/js/jp-shared.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const first = (db, q, ...v) => db.prepare(q).bind(...v).first();

// Rend { changed, group_no } ou { status, error }. `b.from` : le créneau affiché à l'organisateur ; `b.over` : accepte un créneau complet.
export async function checkMove(db, p, b) {
  const to = b.slot_id ? Number(b.slot_id) : null;
  if ('from' in b && (b.from || null) !== p.slot_id) return { status: 409, error: 'Cet inscrit vient de changer de créneau : recharge la page.' };
  if (to === p.slot_id) return { changed: false, group_no: p.group_no };
  if (!to) return { changed: true, group_no: null };
  if (!await first(db, 'SELECT id FROM jp_slots WHERE id = ? AND jp_id = ?', to, p.jp_id)) return { status: 400, error: 'Ce créneau n\'existe plus : recharge la page.' };
  const [rules, slots, active, groups, at] = await Promise.all([loadWishRules(db, p.jp_id),
    first(db, 'SELECT COUNT(*) AS n FROM jp_slots WHERE jp_id = ?', p.jp_id),
    first(db, "SELECT COUNT(*) AS n, COALESCE(SUM(slot_id = ?), 0) AS here FROM jp_participants WHERE jp_id = ? AND status != 'annule'", to, p.jp_id),
    db.prepare("SELECT group_no FROM jp_participants WHERE slot_id = ? AND status != 'annule' AND group_no IS NOT NULL").bind(to).all(),
    first(db, 'SELECT COUNT(*) AS n FROM jp_ateliers WHERE jp_id = ? AND active = 1', p.jp_id)]);
  const cap = rules ? jpCapacity(rules, active.n, slots.n) : null; // sans vœux, la journée n'a pas de nombre de places
  if (p.status !== 'annule' && !b.over && slotFull(active.here, cap)) return { status: 409, error: `Ce créneau est complet (${active.here} inscrits pour ${cap} places).` };
  // groupes déjà formés sur ce créneau : il rejoint le moins rempli, sans déranger les autres
  return { changed: true, group_no: p.status === 'annule' ? null : freeGroup(groups.results.map((g) => g.group_no), at.n) };
}

// Sa demande d'échange portait sur l'ancien créneau (table absente tant que la migration 0019 n'est pas collée)
export async function closeSwap(db, p) {
  const before = await openRequests(db, 'swap', { ids: [p.id] });
  if (!before.length) return;
  await db.prepare("UPDATE jp_swaps SET status = 'cancelled' WHERE participant_id = ? AND status = 'open'").bind(p.id).run();
  await logClosed(db, 'swap', before, 'organisateurs');
}

// Nouvelle convocation, seulement à la demande de l'organisateur. Même genre d'e-mail qu'un échange : il vaut annonce du créneau.
export async function tellMoved(c, id) {
  const db = c.env.DB;
  try {
    const p = await first(db, 'SELECT * FROM jp_participants WHERE id = ?', id);
    if (!p?.slot_id || !p.email || p.status === 'annule' || !mailReady(c.env) || !jpSlotVisible(await loadWishRules(db, p.jp_id))) return { sent: 0 };
    const [jp, s, place, url] = await Promise.all([first(db, 'SELECT name FROM jp_days WHERE id = ?', p.jp_id),
      first(db, 'SELECT day, start_time FROM jp_slots WHERE id = ?', p.slot_id), loadPlace(db, p.jp_id), siteUrl(c.env, db, c)]);
    const hour = String(rotation(0, s.start_time, 0, 0).convocation).replace(':', ' h ');
    return await sendMails(c.env, db, [{ kind: 'echange_jp', ref: `jpp${p.id}|${p.slot_id}`, to: p.email, name: `${p.first_name} ${p.last_name}`,
      subject: `Ton créneau a changé : ${longDate(s.day)}, convocation à ${hour}`,
      html: layout({ title: 'Ton créneau a changé', intro: `Les organisateurs ont changé ton créneau pour <b>${esc(jp.name)}</b>. Voici le nouveau :`,
        rows: [['Date', esc(longDate(s.day))], ['Convocation', esc(hour)], ...(place ? [['Lieu', esc(place)]] : []), ['Ton code d\'accès', `<span style="letter-spacing:2px">${esc(p.code)}</span>`]],
        button: { url: `${url}/#/?role=etudiant&code=${encodeURIComponent(p.code)}`, label: 'Ouvrir mon espace' },
        after: 'Ton ancien créneau n\'est plus valable. Si tu avais déjà téléchargé ta convocation, télécharge la nouvelle dans ton espace. Un problème avec ce changement ? Réponds vite à cet e-mail.' }) }]);
  } catch (e) { console.error('e-mail changement de créneau', e); return { sent: 0, failed: 1 }; }
}

// Changement de groupe dans le même créneau. `b.group_from` : le groupe affiché à l'organisateur. Rend { changed } ou { status, error }.
export async function moveGroup(db, p, b) {
  const stale = { status: 409, error: 'Cet inscrit vient de changer de groupe ou de créneau : recharge la page.' };
  if ('group_from' in b && (b.group_from || null) !== p.group_no) return stale;
  const n = (await first(db, 'SELECT COUNT(*) AS n FROM jp_ateliers WHERE jp_id = ? AND active = 1', p.jp_id)).n;
  const error = groupError(p, b.group_no, n);
  if (error) return { status: 400, error };
  if (b.group_no === p.group_no) return { changed: false };
  // rien ne s'écrit si un échange ou un autre organisateur est passé entre-temps
  const r = await db.prepare("UPDATE jp_participants SET group_no = ? WHERE id = ? AND slot_id = ? AND group_no = ? AND status != 'annule'").bind(b.group_no, p.id, p.slot_id, p.group_no).run();
  return r.meta.changes ? { changed: true } : stale;
}

// Même genre d'e-mail que pour un créneau : il redonne la convocation, qui ne change pas. Rien tant que les créneaux ne sont pas publiés.
export async function tellGroup(c, id) {
  const db = c.env.DB;
  try {
    const p = await first(db, 'SELECT * FROM jp_participants WHERE id = ?', id);
    if (!p?.slot_id || !p.group_no || !p.email || p.status === 'annule' || !mailReady(c.env) || !jpSlotVisible(await loadWishRules(db, p.jp_id))) return { sent: 0 };
    const [jp, s, place, url] = await Promise.all([first(db, 'SELECT name, show_planning FROM jp_days WHERE id = ?', p.jp_id),
      first(db, 'SELECT day, start_time FROM jp_slots WHERE id = ?', p.slot_id), loadPlace(db, p.jp_id), siteUrl(c.env, db, c)]);
    const hour = String(rotation(0, s.start_time, 0, 0).convocation).replace(':', ' h ');
    return await sendMails(c.env, db, [{ kind: 'echange_jp', ref: `jpp${p.id}|${p.slot_id}`, to: p.email, name: `${p.first_name} ${p.last_name}`,
      subject: `Ton groupe a changé : groupe ${p.group_no}`,
      html: layout({ title: 'Ton groupe a changé', intro: `Les organisateurs t'ont changé de groupe pour <b>${esc(jp.name)}</b>. Ton créneau reste le même.`,
        rows: [['Nouveau groupe', `Groupe ${p.group_no}`], ['Date', esc(longDate(s.day))], ['Convocation', esc(hour)], ...(place ? [['Lieu', esc(place)]] : []), ['Ton code d\'accès', `<span style="letter-spacing:2px">${esc(p.code)}</span>`]],
        button: { url: `${url}/#/?role=etudiant&code=${encodeURIComponent(p.code)}`, label: 'Ouvrir mon espace' },
        after: `${jp.show_planning ? 'Ton ordre de passage dans les ateliers change aussi : il est à jour dans ton espace. ' : ''}Si tu avais déjà téléchargé ta convocation, télécharge la nouvelle. Un problème avec ce changement ? Réponds vite à cet e-mail.` }) }]);
  } catch (e) { console.error('e-mail changement de groupe', e); return { sent: 0, failed: 1 }; }
}
