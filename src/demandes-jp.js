// Suivi des demandes d'échange et de binôme d'une journée procédure (onglet « Suivi des demandes »).
// Les dates de création et d'accord sont dans jp_swaps et jp_duos ; la fin d'une demande (retrait, annulation) et sa raison
// sont notées dans jp_request_log (migration 0022). Sans cette table, le suivi marche, sans date ni raison de fin.
import { loadWishRules } from './voeux-jp.js';
import { syncDuos } from './binomes-jp.js';
import { rotation, tidySlots, jpSlotVisible, cleanSwapRules, jpSwapWindow, cleanDuoRules, jpDuoWindow, swapDemand, requestCounts } from '../public/js/jp-shared.js';

const TABLES = { swap: 'jp_swaps', duo: 'jp_duos' };
const rowsOf = async (db, q, ...v) => (await db.prepare(q).bind(...v).all()).results;
const parse = (t, d) => { try { return JSON.parse(t) ?? d; } catch { return d; } };

// Demandes encore ouvertes de ces inscrits (ou de toute la journée), à relever avant une action qui peut les fermer
export async function openRequests(db, kind, { ids = null, jpId = null }) {
  try {
    const rows = jpId ? await rowsOf(db, `SELECT id FROM ${TABLES[kind]} WHERE jp_id = ? AND status = 'open'`, jpId)
      : await rowsOf(db, `SELECT id FROM ${TABLES[kind]} WHERE status = 'open' AND participant_id IN (${ids.map(() => '?').join(',')})`, ...ids);
    return rows.map((r) => r.id);
  } catch { return []; }
}

// Note la fin des demandes `refs` qui ont vraiment été fermées. Ne bloque jamais l'action en cours.
export async function logClosed(db, kind, refs, why, byId = null) {
  if (!refs.length) return;
  try {
    await db.batch(refs.map((id) => db.prepare(`INSERT OR IGNORE INTO jp_request_log (kind, ref_id, jp_id, why, by_id)
      SELECT ?, id, jp_id, ?, ? FROM ${TABLES[kind]} WHERE id = ? AND status IN ('cancelled', 'broken')`).bind(kind, why, byId, id)));
  } catch (e) { console.error('suivi des demandes', e.message); }
}

export function registerJpRequests(app, h) {
  const { need, httpError, all, one } = h;
  const rulesOf = async (db, key) => parse((await one(db, 'SELECT value FROM settings WHERE key = ?', key))?.value, null);

  app.get('/jp/:id/demandes', need('admin'), async (c) => {
    const db = c.env.DB; const id = Number(c.req.param('id'));
    if (!await one(db, 'SELECT id FROM jp_days WHERE id = ?', id)) throw httpError(404, 'Journée introuvable');
    await syncDuos(c, id);
    const person = (a) => `${a}.first_name || ' ' || ${a}.last_name`;
    const list = (table, cols) => all(db, `SELECT r.id, r.status, r.created_at, r.done_at, r.participant_id, r.partner_id, ${cols} a.slot_id, a.group_no, a.status AS a_status, b.group_no AS b_group,
      ${person('a')} AS owner, ${person('b')} AS partner FROM ${table} r JOIN jp_participants a ON a.id = r.participant_id LEFT JOIN jp_participants b ON b.id = r.partner_id WHERE r.jp_id = ?`, id).catch(() => null);
    const [swaps, duos, log, slotRows, wishRules, sr, dr] = await Promise.all([list('jp_swaps', 'r.wanted, r.from_slot, r.to_slot,'), list('jp_duos', ''),
      all(db, `SELECT l.kind, l.ref_id, l.why, l.at, ${person('p')} AS by_name FROM jp_request_log l LEFT JOIN jp_participants p ON p.id = l.by_id WHERE l.jp_id = ?`, id).catch(() => null),
      all(db, 'SELECT id, day, start_time FROM jp_slots WHERE jp_id = ? ORDER BY day, start_time', id), loadWishRules(db, id), rulesOf(db, `jp_swaps:${id}`), rulesOf(db, `jp_duos:${id}`)]);
    const slots = tidySlots(slotRows).map((s) => ({ id: s.id, day: s.day, convocation: rotation(0, s.start_time, 0, 0).convocation }));
    const visible = jpSlotVisible(wishRules);
    const swapRules = cleanSwapRules(sr); const duoRules = cleanDuoRules(dr);
    const ends = new Map((log || []).map((l) => [`${l.kind}${l.ref_id}`, l]));
    const row = (kind, r, stillOpen) => {
      const end = ends.get(`${kind}${r.id}`);
      // une demande ouverte qui ne peut plus aboutir n'attend plus personne
      const state = r.status !== 'open' ? r.status : r.a_status === 'annule' ? 'gone' : stillOpen ? 'open' : 'expired';
      return { kind, id: r.id, state, owner: r.owner, partner: r.partner, created_at: r.created_at, done_at: r.done_at, ended_at: end?.at || null, why: end?.why || null, by: end?.by_name || null, slot_id: r.slot_id };
    };
    const rows = [
      ...(swaps || []).map((r) => ({ ...row('swap', r, visible && jpSwapWindow(swapRules, [slots.find((s) => s.id === r.slot_id)]).ok), wanted: parse(r.wanted, []), from_slot: r.from_slot, to_slot: r.to_slot })),
      ...(duos || []).map((r) => ({ ...row('duo', r, jpDuoWindow(duoRules, visible, r).ok), group: r.status === 'done' && r.group_no && r.group_no === r.b_group ? r.group_no : null })),
    ].sort((x, y) => String(y.ended_at || y.done_at || y.created_at).localeCompare(String(x.ended_at || x.done_at || x.created_at)) || y.id - x.id);
    return c.json({ slots, rows, counts: requestCounts(rows), demand: swapDemand(slots, rows), missing: { swaps: !swaps, duos: !duos, log: !log }, open: { swaps: visible && swapRules.open, duos: visible && duoRules.open && Date.now() < new Date(duoRules.until).getTime() } });
  });
}
