// Vœux de créneau des journées procédure : chaque inscrit dit quels créneaux sont idéaux, possibles ou impossibles,
// les organisateurs calculent l'attribution (dans le navigateur, public/js/matching.js), l'appliquent, puis publient.
// Réglages dans settings (clé `jp_wishes:<id>`), vœux sur la ligne de l'inscrit (migration 0018).
import { openRequests, logClosed } from './demandes-jp.js';
import { layout, sendMails, mailReady, siteUrl, longDate } from './mail.js';
import { tidySlots, rotation, cleanWishRules, jpWishesOpen, checkJpWishes, autoInvitees } from '../public/js/jp-shared.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const MISSING = 'Les vœux ne sont pas encore prêts : il faut coller la migration 0018 dans la console D1 (voir État du système).';
const hm = (t) => String(t || '').replace(':', ' h ');
const parseJson = (t) => { try { return JSON.parse(t || 'null'); } catch { return null; } };

export const wishRulesKey = (id) => `jp_wishes:${Number(id)}`;
// Lieu de la journée (au moins la ville) : montré aux inscrits et repris dans les e-mails
export const placeKey = (id) => `jp_place:${Number(id)}`;
export async function loadPlace(db, id) {
  const r = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(placeKey(id)).first();
  return parseJson(r?.value) || '';
}
export async function loadWishRules(db, id) {
  const r = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(wishRulesKey(id)).first();
  return cleanWishRules(parseJson(r?.value));
}

// Ce que l'inscrit voit de ses vœux (null si la journée n'en utilise pas)
export function myWishes(rules, slots, p) {
  if (!rules) return null;
  const c = checkJpWishes(slots, rules, parseJson(p.wishes));
  return { open: jpWishesOpen(rules), published: rules.published, until: rules.until, min: c.min, max_ideal: rules.max_ideal, saved_at: p.wishes_at || null, mine: c.wishes,
    slots: slots.map((s) => ({ id: s.id, day: s.day, start_time: s.start_time, end: s.end, convocation: s.convocation })) };
}

// une ligne du journal par inscrit : jpp<inscrit>, suivi du créneau pour l'annonce (un créneau changé se réannonce)
const refOf = (kind, p) => `jpp${p.id}${kind === 'voeux_creneau' ? `|${p.slot_id}` : ''}`;

// Compose et envoie un des trois messages (invitation, relance, créneau) à ces inscrits
async function sendWishMails(c, { jp, slots, rules }, kind, people) {
  const db = c.env.DB;
  const url = await siteUrl(c.env, db, c);
  const until = rules.until ? new Date(rules.until).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }) : null;
  const [place, at] = await Promise.all([loadPlace(db, jp.id), db.prepare('SELECT COUNT(*) AS n FROM jp_ateliers WHERE jp_id = ? AND active = 1').bind(jp.id).first()]);
  // seule l'heure de convocation est annoncée, comme dans l'espace de l'inscrit
  const conv = (s) => (s ? hm(rotation(0, s.start_time, 0, 0).convocation) : '');
  const where = place ? [['Lieu', esc(place)]] : [];
  const program = at.n ? [['Programme', `${at.n} atelier${at.n > 1 ? 's' : ''} de ${jp.atelier_minutes} min, tous dans le même créneau`]] : [];
  const list = slots.map((s) => `${esc(longDate(s.day))}, ${esc(conv(s))}`).join('<br>');
  const code = (p) => ['Ton code d\'accès', `<span style="letter-spacing:2px">${esc(p.code)}</span>`];
  const msgs = people.map((p) => {
    const base = { kind, ref: refOf(kind, p), to: p.email, name: `${p.first_name} ${p.last_name}` };
    const button = (label) => ({ url: `${url}/#/?role=etudiant&code=${encodeURIComponent(p.code)}`, label });
    if (kind === 'voeux_creneau') {
      const s = slots.find((x) => x.id === p.slot_id);
      return { ...base, subject: `Ton créneau : ${jp.name}`,
        html: layout({ title: `Ton créneau est fixé, ${p.first_name}`, intro: `Voici ton créneau pour <b>${esc(jp.name)}</b> :`,
          rows: [['Date', esc(longDate(s?.day))], ['Convocation', esc(conv(s))], ...where, code(p)], button: button('Ouvrir mon espace'),
          after: 'Sois là à l\'heure de convocation. Tu peux télécharger ta convocation dans ton espace ; ton groupe et ton parcours s\'y ajoutent dès qu\'ils sont prêts. Un vrai empêchement ? Regarde d\'abord si tu peux échanger ton créneau avec un autre inscrit depuis ton espace. Sinon, réponds vite à cet e-mail : on cherche une solution selon les places.' }) };
    }
    const again = kind === 'voeux_relance';
    return { ...base, subject: again ? `Il manque tes vœux de créneau : ${jp.name}` : `Choisis tes créneaux : ${jp.name}`,
      html: layout({ title: again ? `On attend tes vœux, ${p.first_name}` : `À toi de choisir, ${p.first_name}`,
        intro: `Ta place pour <b>${esc(jp.name)}</b> est réservée. Dis-nous, pour chaque créneau, s'il est idéal, possible ou impossible pour toi : ça prend une minute.`,
        rows: [...where, ['Créneaux (heure de convocation)', list], ...program, ...(until ? [['À faire avant le', esc(until)]] : []), code(p)], button: button('Donner mes vœux'),
        after: 'Tu peux changer tes vœux autant de fois que tu veux jusqu\'à la date limite, avec ce même lien : seul le dernier enregistrement compte. Ce lien est personnel : ne le transfère pas.<br><br>On respecte au mieux tes impossibles et on donne un créneau idéal au plus grand nombre ; l\'ordre de réponse ne compte pas. Sans réponse, tu seras placé sur n\'importe quel créneau.' }) };
  });
  return sendMails(c.env, db, msgs);
}

// Envoi automatique du code, si l'organisateur l'a choisi : à l'ouverture des vœux, puis à chaque inscrit ajouté tant qu'ils
// sont ouverts (`only` : les codes des nouveaux). Un échec d'envoi ne bloque jamais l'action : l'inscrit reste à prévenir au bouton.
export async function autoInvite(c, jpId, only = null) {
  const db = c.env.DB;
  try {
    const rules = await loadWishRules(db, jpId);
    if (!rules?.auto_invite || !jpWishesOpen(rules) || !mailReady(c.env)) return null;
    const rows = async (q, ...v) => (await db.prepare(q).bind(...v).all()).results;
    const [jp, slots, people, log] = await Promise.all([db.prepare('SELECT * FROM jp_days WHERE id = ?').bind(jpId).first(),
      rows('SELECT id, day, start_time FROM jp_slots WHERE jp_id = ? ORDER BY day, start_time', jpId),
      rows("SELECT * FROM jp_participants WHERE jp_id = ? AND status != 'annule'", jpId),
      rows("SELECT DISTINCT ref FROM mail_log WHERE kind = 'voeux_invitation' AND status = 'sent' AND ref LIKE 'jpp%'")]);
    const list = autoInvitees(people, new Set(log.map((r) => Number(r.ref.slice(3)))), only);
    if (!jp || !list.length) return null;
    return await sendWishMails(c, { jp, slots: tidySlots(slots), rules }, 'voeux_invitation', list);
  } catch (e) { console.error('invitation automatique', e); return { sent: 0, skipped: 0, failed: 0, error: true }; }
}

export function registerJpWishes(app, h) {
  const { need, httpError, all, one, run } = h;

  async function context(db, id) {
    const jp = await one(db, 'SELECT * FROM jp_days WHERE id = ?', id);
    if (!jp) throw httpError(404, 'Journée introuvable');
    const slots = tidySlots(await all(db, 'SELECT id, day, start_time FROM jp_slots WHERE jp_id = ? ORDER BY day, start_time', jp.id));
    return { jp, slots, rules: await loadWishRules(db, jp.id) };
  }
  const ready = (db) => one(db, 'SELECT wishes, wishes_at FROM jp_participants LIMIT 1').then(() => true, () => false);
  const active = (db, id) => all(db, "SELECT * FROM jp_participants WHERE jp_id = ? AND status != 'annule' ORDER BY id", id);
  const sentRefs = async (db, kind) => new Set((await all(db, "SELECT DISTINCT ref FROM mail_log WHERE kind = ? AND status = 'sent' AND ref LIKE 'jpp%'", kind)).map((r) => r.ref));

  async function targets(db, jp, kind) {
    const people = await active(db, jp.id);
    if (kind === 'voeux_relance') return people.filter((p) => !p.wishes_at);
    const done = await sentRefs(db, kind);
    // après un échange, l'inscrit a déjà reçu sa nouvelle convocation
    if (kind === 'voeux_creneau') for (const r of await sentRefs(db, 'echange_jp')) done.add(r);
    return people.filter((p) => (kind === 'voeux_creneau' ? p.slot_id : true) && !done.has(refOf(kind, p)));
  }

  app.get('/jp/:id/voeux', need('admin'), async (c) => {
    const db = c.env.DB;
    const { jp, rules } = await context(db, c.req.param('id'));
    if (!await ready(db)) return c.json({ rules, missing_migration: true });
    const [invitation, relance, creneau] = await Promise.all(['voeux_invitation', 'voeux_relance', 'voeux_creneau'].map((k) => targets(db, jp, k)));
    const done = [...await sentRefs(db, 'voeux_invitation')].map((r) => Number(r.slice(3)));
    const last = await one(db, "SELECT MAX(created_at) AS at FROM mail_log WHERE kind = 'voeux_relance' AND status = 'sent' AND ref IN (SELECT 'jpp' || id FROM jp_participants WHERE jp_id = ?)", jp.id);
    return c.json({ rules, mail_ready: mailReady(c.env), pending: { auto: autoInvitees(await active(db, jp.id), new Set(done)).length, invitation: invitation.length, relance: relance.length, creneau: creneau.length }, last_reminder: last?.at || null });
  });

  // Réglages, ouverture et publication. Ouvrir les vœux masque les créneaux ; publier ferme les vœux.
  app.put('/jp/:id/voeux', need('admin'), async (c) => {
    const db = c.env.DB;
    const { jp, slots, rules } = await context(db, c.req.param('id'));
    if (!await ready(db)) throw httpError(400, MISSING);
    const b = await c.req.json();
    const next = cleanWishRules({ ...(rules || {}), ...b });
    if (b.open) {
      if (slots.length < 2) throw httpError(400, 'Il faut au moins deux créneaux pour ouvrir les vœux.');
      if (next.until && new Date(next.until).getTime() <= Date.now()) throw httpError(400, 'La date limite est déjà passée.');
      next.published = false;
    }
    if (b.published) next.open = false;
    await run(db, 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', wishRulesKey(jp.id), JSON.stringify(next));
    // l'écran envoie `auto_invite` avec les réglages, après confirmation du nombre d'envois
    return c.json({ rules: next, mail: b.auto_invite ? await autoInvite(c, jp.id) : null });
  });

  // Applique une attribution : { places: { <id du créneau>: [ids des inscrits] } }. Une requête par lot de 90 inscrits.
  app.post('/jp/:id/voeux/apply', need('admin'), async (c) => {
    const db = c.env.DB;
    const { jp, slots, rules } = await context(db, c.req.param('id'));
    if (!rules) throw httpError(400, 'Enregistre d\'abord les réglages des vœux.');
    if (rules.published) throw httpError(400, 'Les créneaux sont publiés : masque-les avant de refaire l\'attribution.');
    if (jpWishesOpen(rules)) throw httpError(400, 'Les vœux sont encore ouverts : ferme-les avant d\'appliquer l\'attribution.');
    const { places } = await c.req.json();
    const known = new Set((await active(db, jp.id)).map((p) => p.id));
    const seen = new Set(); const stmts = [];
    for (const [slot, ids] of Object.entries(places || {})) {
      if (!slots.some((s) => s.id === Number(slot)) || !Array.isArray(ids)) throw httpError(400, 'Les créneaux ont changé : recalcule l\'attribution.');
      for (const id of ids) {
        if (!known.has(id) || seen.has(id)) throw httpError(400, 'La liste des inscrits a changé : recalcule l\'attribution.');
        seen.add(id);
      }
      for (let i = 0; i < ids.length; i += 90) {
        const part = ids.slice(i, i + 90);
        stmts.push(db.prepare(`UPDATE jp_participants SET slot_id = ?, group_no = NULL WHERE jp_id = ? AND id IN (${part.map(() => '?').join(',')})`).bind(Number(slot), jp.id, ...part));
      }
    }
    if (seen.size !== known.size) throw httpError(400, 'La liste des inscrits a changé : recalcule l\'attribution.');
    await db.batch(stmts);
    // les demandes d'échange portaient sur l'ancienne attribution (table absente tant que la migration 0019 n'est pas collée)
    const before = await openRequests(db, 'swap', { jpId: jp.id });
    await run(db, "UPDATE jp_swaps SET status = 'cancelled' WHERE jp_id = ? AND status = 'open'", jp.id).catch(() => {});
    await logClosed(db, 'swap', before, 'attribution');
    return c.json({ placed: seen.size });
  });

  // E-mails : invitation (une seule fois par inscrit), relance (sans vœux), créneau attribué (après publication)
  app.post('/jp/:id/voeux/mail', need('admin'), async (c) => {
    const db = c.env.DB;
    const { jp, slots, rules } = await context(db, c.req.param('id'));
    if (!await ready(db)) throw httpError(400, MISSING);
    const kind = { invitation: 'voeux_invitation', relance: 'voeux_relance', creneau: 'voeux_creneau' }[(await c.req.json()).kind];
    if (!kind) throw httpError(400, 'Message inconnu');
    if (kind === 'voeux_creneau' ? !rules?.published : !jpWishesOpen(rules)) throw httpError(400, kind === 'voeux_creneau' ? 'Publie d\'abord les créneaux.' : 'Ouvre d\'abord les vœux.');
    const people = await targets(db, jp, kind);
    if (!people.length) return c.json({ sent: 0, skipped: 0, failed: 0, ready: mailReady(c.env), none: true });
    return c.json({ ...await sendWishMails(c, { jp, slots, rules }, kind, people), total: people.length });
  });

  // ---------- espace de l'inscrit ----------
  app.post('/me/journee/voeux', need('participant'), async (c) => {
    const db = c.env.DB;
    const p = await one(db, 'SELECT * FROM jp_participants WHERE id = ?', c.get('session').subject_id);
    if (!p || p.status === 'annule') throw httpError(400, 'Inscription annulée.');
    const { slots, rules } = await context(db, p.jp_id);
    if (!jpWishesOpen(rules)) throw httpError(400, 'Les vœux sont fermés.');
    const r = checkJpWishes(slots, rules, (await c.req.json()).wishes);
    if (r.errors.length) throw httpError(400, r.errors.join(' '));
    await run(db, "UPDATE jp_participants SET wishes = ?, wishes_at = datetime('now') WHERE id = ?", JSON.stringify(r.wishes), p.id);
    return c.json({ ok: true });
  });
}
