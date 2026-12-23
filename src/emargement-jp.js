// Émargement des journées procédure : QR code de la convocation (jeton distinct du code d'accès), liste par créneau,
// et code d'accueil à donner au bénévole qui tient l'accueil. Migration 0021. Même principe que l'accueil des ECOS (src/accueil.js), avec un compte à part.
import { rotation, parisToday } from '../public/js/jp-shared.js';

const MISSING = 'L\'émargement n\'est pas encore prêt : il faut coller la migration 0021 dans la console D1 (voir État du système).';
export const accueilKey = (id) => `jp_accueil:${Number(id)}`;
export const jpCheckinReady = (db) => db.prepare('SELECT checkin FROM jp_participants LIMIT 1').first().then(() => true, () => false);

// Journée ouverte par un code d'accueil, avec ses dates (celles des créneaux)
export async function jpByAccueilCode(db, code) {
  const r = await db.prepare("SELECT key FROM settings WHERE key LIKE 'jp_accueil:%' AND value = ?").bind(JSON.stringify(code)).first().catch(() => null);
  if (!r) return null;
  return db.prepare(`SELECT j.id, j.name, COALESCE((SELECT MIN(day) FROM jp_slots WHERE jp_id = j.id), j.starts_on) AS starts_on,
    COALESCE((SELECT MAX(day) FROM jp_slots WHERE jp_id = j.id), j.ends_on, j.starts_on) AS ends_on FROM jp_days j WHERE j.id = ?`).bind(Number(r.key.split(':')[1])).first();
}

// Jeton de l'inscrit, créé à la première demande
export async function jpToken(db, id, genCode, httpError) {
  if (!await jpCheckinReady(db)) throw httpError(409, MISSING);
  const q = () => db.prepare('SELECT checkin, checked_in_at FROM jp_participants WHERE id = ?').bind(id).first();
  let p = await q();
  if (!p) throw httpError(404, 'Inscription introuvable');
  if (!p.checkin) { await db.prepare('UPDATE jp_participants SET checkin = ? WHERE id = ? AND checkin IS NULL').bind(genCode(12), id).run(); p = await q(); }
  return { token: p.checkin, checked_in_at: p.checked_in_at };
}

export function registerEmargementJp(app, h) {
  const { need, httpError, all, one, run, genCode } = h;
  const conv = (s) => rotation(0, s.start_time, 0, 0).convocation;
  // le compte d'accueil ne voit que sa journée
  const sameJp = (c, jpId) => {
    const s = c.get('session');
    if (s.kind === 'accueil_jp' && Number(s.subject_id) !== Number(jpId)) throw httpError(403, 'Cette personne est inscrite à une autre journée.');
  };
  const presence = (db, id, present) => run(db, 'UPDATE jp_participants SET checked_in_at = ? WHERE id = ?', present ? new Date().toISOString() : null, id);

  app.post('/checkin-jp/:token', need('admin', 'accueil_jp'), async (c) => {
    const db = c.env.DB;
    if (!await jpCheckinReady(db)) throw httpError(409, MISSING);
    const p = await one(db, 'SELECT * FROM jp_participants WHERE checkin = ?', c.req.param('token'));
    if (!p) throw httpError(404, 'QR code inconnu');
    sameJp(c, p.jp_id);
    const [jp, slot] = await Promise.all([one(db, 'SELECT id, name FROM jp_days WHERE id = ?', p.jp_id), one(db, 'SELECT * FROM jp_slots WHERE id = ?', p.slot_id)]);
    const already = !!p.checked_in_at;
    if (!already && p.status !== 'annule') await presence(db, p.id, true);
    return c.json({ jp, already, at: p.checked_in_at, participant: { id: p.id, first_name: p.first_name, last_name: p.last_name, status: p.status, group: p.group_no },
      slot: slot ? { day: slot.day, convocation: conv(slot) } : null, wrong_day: !!slot && slot.day !== parisToday() });
  });

  app.get('/jp/:id/emargement', need('admin', 'accueil_jp'), async (c) => {
    const db = c.env.DB; const id = c.req.param('id');
    sameJp(c, id);
    const jp = await one(db, 'SELECT id, name FROM jp_days WHERE id = ?', id);
    if (!jp) throw httpError(404, 'Journée introuvable');
    if (!await jpCheckinReady(db)) return c.json({ jp, missing_migration: true });
    const [slots, people, code] = await Promise.all([
      all(db, 'SELECT id, day, start_time FROM jp_slots WHERE jp_id = ? ORDER BY day, start_time', id),
      all(db, "SELECT id, first_name, last_name, slot_id, group_no, checked_in_at FROM jp_participants WHERE jp_id = ? AND status != 'annule' ORDER BY last_name, first_name", id),
      c.get('session').kind === 'admin' ? one(db, 'SELECT value FROM settings WHERE key = ?', accueilKey(id)) : null]);
    return c.json({ jp, slots: slots.map((s) => ({ id: s.id, day: s.day, convocation: conv(s) })), people, ...(code ? { code: JSON.parse(code.value) } : {}) });
  });

  app.post('/participants/:id/presence', need('admin', 'accueil_jp'), async (c) => {
    const db = c.env.DB;
    if (!await jpCheckinReady(db)) throw httpError(409, MISSING);
    const p = await one(db, 'SELECT id, jp_id, status FROM jp_participants WHERE id = ?', c.req.param('id'));
    if (!p) throw httpError(404, 'Inscription introuvable');
    sameJp(c, p.jp_id);
    const present = !!(await c.req.json()).present;
    if (present && p.status === 'annule') throw httpError(400, 'Cette inscription est annulée.');
    await presence(db, p.id, present);
    return c.json({ ok: true });
  });

  // Nouveau code d'accueil : l'ancien ne marche plus et déconnecte ceux qui l'utilisaient
  app.post('/jp/:id/accueil-code', need('admin'), async (c) => {
    const db = c.env.DB; const id = c.req.param('id');
    if (!await one(db, 'SELECT id FROM jp_days WHERE id = ?', id)) throw httpError(404, 'Journée introuvable');
    const code = genCode(8);
    await run(db, 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', accueilKey(id), JSON.stringify(code));
    await run(db, "DELETE FROM auth_sessions WHERE kind = 'accueil_jp' AND subject_id = ?", Number(id));
    return c.json({ code });
  });
}
