// Échanges de créneau entre inscrits d'une journée procédure, sur le modèle des ECOS (src/planning.js), en plus simple :
// une demande avec des créneaux recherchés est montrée, sans nom, aux inscrits de ces créneaux ; sans créneau recherché,
// elle reste privée et ne s'accepte qu'avec son code. Accepter échange tout de suite créneau et groupe.
// Réglages dans settings (clé `jp_swaps:<id>`), demandes dans jp_swaps (migration 0019).
import { layout, sendMails, siteUrl, longDate, getSettings } from './mail.js';
import { loadWishRules, loadPlace } from './voeux-jp.js';
import { openRequests, logClosed } from './demandes-jp.js';
import { syncDuos } from './binomes-jp.js';
import { tidySlots, rotation, jpSlotVisible, cleanSwapRules, jpSwapWindow } from '../public/js/jp-shared.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const MISSING = 'Les échanges ne sont pas encore prêts : il faut coller la migration 0019 dans la console D1 (voir État du système).';
const parse = (t, d) => { try { return JSON.parse(t) ?? d; } catch { return d; } };

export function registerJpSwaps(app, h) {
  const { need, httpError, all, one, run, genCode } = h;
  const key = (id) => `jp_swaps:${Number(id)}`;
  const ready = (db) => one(db, 'SELECT id FROM jp_swaps LIMIT 1').then(() => true, () => false);
  const loadRules = async (db, id) => cleanSwapRules(parse((await one(db, 'SELECT value FROM settings WHERE key = ?', key(id)))?.value, null));
  const loadSlots = async (db, id) => tidySlots(await all(db, 'SELECT id, day, start_time FROM jp_slots WHERE jp_id = ? ORDER BY day, start_time', id))
    .map((s) => ({ id: s.id, day: s.day, convocation: rotation(0, s.start_time, 0, 0).convocation }));

  // ---------- organisateurs ----------
  app.get('/jp/:id/echanges', need('admin'), async (c) => {
    const db = c.env.DB; const id = c.req.param('id');
    const rules = await loadRules(db, id);
    if (!await ready(db)) return c.json({ rules, missing_migration: true });
    const rows = await all(db, `SELECT s.id, s.status, s.wanted, s.created_at, s.done_at, s.from_slot, s.to_slot, a.slot_id AS now_slot,
      a.first_name || ' ' || a.last_name AS owner, b.first_name || ' ' || b.last_name AS partner
      FROM jp_swaps s JOIN jp_participants a ON a.id = s.participant_id LEFT JOIN jp_participants b ON b.id = s.partner_id
      WHERE s.jp_id = ? AND s.status IN ('open', 'done') ORDER BY s.id DESC`, id);
    return c.json({ rules, visible: jpSlotVisible(await loadWishRules(db, id)), rows: rows.map((r) => ({ ...r, wanted: parse(r.wanted, []) })) });
  });
  app.put('/jp/:id/echanges', need('admin'), async (c) => {
    const db = c.env.DB; const id = c.req.param('id');
    if (!await one(db, 'SELECT id FROM jp_days WHERE id = ?', id)) throw httpError(404, 'Journée introuvable');
    if (!await ready(db)) throw httpError(400, MISSING);
    const rules = cleanSwapRules({ ...await loadRules(db, id), ...await c.req.json() });
    await run(db, 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key(id), JSON.stringify(rules));
    return c.json({ rules });
  });

  // ---------- espace de l'inscrit ----------
  async function me(c) {
    const db = c.env.DB;
    const p = await one(db, 'SELECT * FROM jp_participants WHERE id = ?', c.get('session').subject_id);
    if (!p || p.status === 'annule') throw httpError(400, 'Inscription annulée.');
    const [rules, wishRules, slots] = await Promise.all([loadRules(db, p.jp_id), loadWishRules(db, p.jp_id), loadSlots(db, p.jp_id)]);
    const slot = (id) => slots.find((s) => s.id === id);
    const win = (...ids) => (!jpSlotVisible(wishRules) ? { ok: false, why: 'Les créneaux ne sont pas encore publiés.' } : jpSwapWindow(rules, ids.map(slot)));
    return { db, p, rules, slots, slot, win };
  }
  const mustReady = async (db) => { if (!await ready(db)) throw httpError(400, 'Les échanges ne sont pas ouverts.'); };

  app.get('/me/journee/echanges', need('participant'), async (c) => {
    const { db, p, rules, slots, slot, win } = await me(c);
    if (!rules.open || !await ready(db)) return c.json({ enabled: false });
    const w = win(p.slot_id);
    const [mine, board, done] = await Promise.all([
      one(db, "SELECT code, wanted FROM jp_swaps WHERE participant_id = ? AND status = 'open'", p.id),
      all(db, `SELECT s.code, s.wanted, a.slot_id FROM jp_swaps s JOIN jp_participants a ON a.id = s.participant_id
        WHERE s.jp_id = ? AND s.status = 'open' AND s.participant_id != ? AND a.status != 'annule' AND s.wanted != '[]' ORDER BY s.id`, p.jp_id, p.id),
      one(db, "SELECT COUNT(*) AS n FROM jp_swaps WHERE status = 'done' AND (participant_id = ? OR partner_id = ?)", p.id, p.id),
    ]);
    const duo = await one(db, "SELECT id FROM jp_duos WHERE status = 'done' AND (participant_id = ? OR partner_id = ?)", p.id, p.id).catch(() => null);
    return c.json({ enabled: true, duo: !!duo, open: w.ok, why: w.why || null, until: w.until || null, close_hours: rules.close_hours, done: done.n,
      mine: mine ? { code: mine.code, wanted: parse(mine.wanted, []).map(slot).filter(Boolean) } : null,
      options: w.ok ? slots.filter((s) => s.id !== p.slot_id && win(p.slot_id, s.id).ok) : [],
      // seulement les demandes que je peux accepter : elles cherchent mon créneau
      board: w.ok ? board.filter((o) => o.slot_id !== p.slot_id && parse(o.wanted, []).includes(p.slot_id) && win(p.slot_id, o.slot_id).ok)
        .map((o) => ({ code: o.code, from: slot(o.slot_id) })) : [] });
  });

  app.post('/me/journee/echanges', need('participant'), async (c) => {
    const { db, p, slots, win } = await me(c);
    await mustReady(db);
    const w = win(p.slot_id);
    if (!w.ok) throw httpError(400, w.why);
    const asked = (await c.req.json()).wanted;
    const wanted = slots.map((s) => s.id).filter((id) => id !== p.slot_id && Array.isArray(asked) && asked.map(Number).includes(id));
    if (Array.isArray(asked) && asked.length && !wanted.length) throw httpError(400, 'Choisis un autre créneau que le tien.');
    let code;
    for (let i = 0; i < 10; i++) { code = genCode(6); if (!await one(db, 'SELECT 1 FROM jp_swaps WHERE code = ?', code)) break; }
    const before = await openRequests(db, 'swap', { ids: [p.id] });
    await db.batch([
      db.prepare("UPDATE jp_swaps SET status = 'cancelled' WHERE participant_id = ? AND status = 'open'").bind(p.id),
      db.prepare('INSERT INTO jp_swaps (jp_id, participant_id, wanted, code) VALUES (?,?,?,?)').bind(p.jp_id, p.id, JSON.stringify(wanted), code),
    ]);
    await logClosed(db, 'swap', before, 'remplacee', p.id);
    return c.json({ code });
  });

  app.delete('/me/journee/echanges', need('participant'), async (c) => {
    const { db, p } = await me(c);
    await mustReady(db);
    const before = await openRequests(db, 'swap', { ids: [p.id] });
    await run(db, "UPDATE jp_swaps SET status = 'cancelled' WHERE participant_id = ? AND status = 'open'", p.id);
    await logClosed(db, 'swap', before, 'retiree', p.id);
    return c.json({ ok: true });
  });

  // Une demande que je peux accepter, avec toutes les vérifications ; sert à l'aperçu d'un code comme à l'acceptation
  async function offerFor(ctx, code) {
    const { db, p, slot, win } = ctx;
    await mustReady(db);
    const o = await one(db, `SELECT s.id, s.wanted, a.id AS owner_id, a.slot_id, a.group_no FROM jp_swaps s JOIN jp_participants a ON a.id = s.participant_id
      WHERE s.code = ? AND s.jp_id = ? AND s.status = 'open' AND a.status != 'annule'`, String(code || '').toUpperCase().trim(), p.jp_id);
    if (!o) throw httpError(404, 'Cette demande n\'existe pas ou n\'est plus valable.');
    if (o.owner_id === p.id) throw httpError(400, 'C\'est ta propre demande.');
    if (o.slot_id === p.slot_id) throw httpError(400, 'Vous êtes déjà sur le même créneau.');
    const w = win(p.slot_id, o.slot_id);
    if (!w.ok) throw httpError(400, w.why);
    const wanted = parse(o.wanted, []);
    if (wanted.length && !wanted.includes(p.slot_id)) throw httpError(400, 'Ton créneau ne fait pas partie de ceux que cherche cette personne.');
    return { ...o, slot: slot(o.slot_id) };
  }

  app.get('/me/journee/echanges/:code', need('participant'), async (c) => c.json((await offerFor(await me(c), c.req.param('code'))).slot));

  app.post('/me/journee/echanges/accept', need('participant'), async (c) => {
    const ctx = await me(c); const { db, p } = ctx;
    const o = await offerFor(ctx, (await c.req.json()).code);
    // Une seule transaction. La demande n'est prise que si elle est encore ouverte et si personne n'a bougé entre-temps ;
    // les places ne changent que si elle vient d'être prise par moi (sinon : deux acceptations en même temps).
    const claimed = "EXISTS (SELECT 1 FROM jp_swaps WHERE id = ? AND status = 'done' AND partner_id = ?)";
    const move = (id, from, to, group) => db.prepare(`UPDATE jp_participants SET slot_id = ?, group_no = ? WHERE id = ? AND slot_id = ? AND ${claimed}`).bind(to, group, id, from, o.id, p.id);
    const before = await openRequests(db, 'swap', { ids: [o.owner_id, p.id] });
    const [claim] = await db.batch([
      db.prepare(`UPDATE jp_swaps SET status = 'done', partner_id = ?, from_slot = ?, to_slot = ?, done_at = datetime('now') WHERE id = ? AND status = 'open'
        AND EXISTS (SELECT 1 FROM jp_participants WHERE id = ? AND slot_id = ? AND group_no IS ? AND status != 'annule')
        AND EXISTS (SELECT 1 FROM jp_participants WHERE id = ? AND slot_id = ? AND group_no IS ? AND status != 'annule')`)
        .bind(p.id, o.slot_id, p.slot_id, o.id, o.owner_id, o.slot_id, o.group_no, p.id, p.slot_id, p.group_no),
      move(o.owner_id, o.slot_id, p.slot_id, p.group_no),
      move(p.id, p.slot_id, o.slot_id, o.group_no),
      db.prepare(`UPDATE jp_swaps SET status = 'cancelled' WHERE status = 'open' AND participant_id IN (?, ?) AND ${claimed}`).bind(o.owner_id, p.id, o.id, p.id),
    ]);
    if (!claim.meta.changes) throw httpError(409, 'Trop tard : cette demande vient de changer. Recharge la page.');
    await logClosed(db, 'swap', before, 'autre_echange', p.id);
    await syncDuos(c, p.jp_id, [o.owner_id, p.id]); // changer de créneau annule un binôme
    const mail = notify(c, p.jp_id, [o.owner_id, p.id]).catch((e) => console.error('e-mail échange', e));
    try { c.executionCtx.waitUntil(mail); } catch { await mail; }
    return c.json({ ok: true, now: o.slot });
  });

  // Les deux inscrits reçoivent leur nouvelle convocation (réglage « Échanges de créneaux » de la page Communication)
  async function notify(c, jpId, ids) {
    const db = c.env.DB;
    if (!(await getSettings(db)).auto_swap) return;
    const [jp, people, slots, place, url] = await Promise.all([one(db, 'SELECT name FROM jp_days WHERE id = ?', jpId),
      all(db, 'SELECT * FROM jp_participants WHERE id IN (?, ?)', ...ids), loadSlots(db, jpId), loadPlace(db, jpId), siteUrl(c.env, db, c)]);
    await sendMails(c.env, db, people.map((p) => {
      const s = slots.find((x) => x.id === p.slot_id); const hour = String(s.convocation).replace(':', ' h ');
      return { kind: 'echange_jp', ref: `jpp${p.id}|${p.slot_id}`, to: p.email, name: `${p.first_name} ${p.last_name}`,
        subject: `Échange confirmé : ${longDate(s.day)}, convocation à ${hour}`,
        html: layout({ title: 'Ton échange de créneau est fait', intro: `Ton nouveau créneau pour <b>${esc(jp.name)}</b> :`,
          rows: [['Date', esc(longDate(s.day))], ['Convocation', esc(hour)], ...(place ? [['Lieu', esc(place)]] : []), ['Ton code d\'accès', `<span style="letter-spacing:2px">${esc(p.code)}</span>`]],
          button: { url: `${url}/#/?role=etudiant&code=${encodeURIComponent(p.code)}`, label: 'Ouvrir mon espace' },
          after: 'Ton ancien créneau est passé à l\'autre inscrit : tu n\'as rien d\'autre à faire. Si les groupes sont déjà formés, tu as aussi repris son groupe.' }) };
    }));
  }
}
