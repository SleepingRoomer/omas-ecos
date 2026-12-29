// Après une journée procédure : accès suspendu des absents et justification, retour des présents (qui ouvre les fiches),
// sondage sur le projet de séances entre étudiants. Migration 0024 ; sans elle, tout marche comme avant.
import { rotation, cleanBreaks, tidySlots, parisToday, parisTime, atelierTeam } from '../public/js/jp-shared.js';
import { apresState, isBlocked, fichesFrom, cleanJustification, cleanRetour } from '../public/js/apres-jp-shared.js';
import { sendMails, siteUrl, mailReady } from './mail.js';
import { fichesMail, fichesTargets } from './fiches-mail.js';
import { absenceMail, absenceTargets } from './absence-mail.js';

const MISSING = 'Il reste à coller la migration 0024 dans la console D1 (voir État du système).';
const parse = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } };
const rows = async (db, sql, ...args) => (await db.prepare(sql).bind(...args).all()).results;

const ROW = `SELECT p.id, p.jp_id, p.slot_id, p.first_name, p.last_name, p.status, p.checked_in_at, s.absence, s.justification, s.justified_at, s.retour,
  j.keypoints_published AS k, j.name AS jp_name FROM jp_participants p JOIN jp_days j ON j.id = p.jp_id LEFT JOIN jp_suivi s ON s.participant_id = p.id`;
const rowOf = (db, id) => db.prepare(`${ROW} WHERE p.id = ?`).bind(id).first();

// Lu à chaque requête d'un inscrit : son accès est-il suspendu ?
export async function participantBlocked(db, id) {
  const p = await db.prepare('SELECT p.checked_in_at, s.absence FROM jp_participants p JOIN jp_suivi s ON s.participant_id = p.id WHERE p.id = ?').bind(id).first().catch(() => null);
  return isBlocked(p);
}

// Créneaux finis (heure de Paris, pauses comprises). Sans créneau : à la fin du dernier.
async function endedSlots(db, jpId) {
  const [jp, slots, n, b] = await Promise.all([
    db.prepare('SELECT atelier_minutes, transition_minutes FROM jp_days WHERE id = ?').bind(jpId).first(),
    rows(db, 'SELECT id, day, start_time, animators FROM jp_slots WHERE jp_id = ? ORDER BY day, start_time', jpId),
    db.prepare('SELECT COUNT(*) AS n FROM jp_ateliers WHERE jp_id = ? AND active = 1').bind(jpId).first(),
    db.prepare('SELECT value FROM settings WHERE key = ?').bind(`jp_breaks:${Number(jpId)}`).first()]);
  const now = `${parisToday()} ${parisTime()}`;
  const list = tidySlots(slots).map((s) => ({ ...s, ended: now >= `${s.day} ${rotation(n.n, s.start_time, jp.atelier_minutes, jp.transition_minutes, cleanBreaks(parse(b?.value, []))).end}` }));
  const all = list.length > 0 && list.every((s) => s.ended);
  return { slots: list, ended: (slotId) => list.find((s) => s.id === slotId)?.ended ?? all };
}

// État d'un inscrit pour son espace et pour les fiches. Sans la migration : les fiches suivent les points clés, comme avant.
export async function apresOf(db, id) {
  const p = await rowOf(db, id).catch(() => null);
  if (!p) {
    const r = await db.prepare('SELECT j.keypoints_published AS k FROM jp_participants p JOIN jp_days j ON j.id = p.jp_id WHERE p.id = ?').bind(id).first();
    return { state: null, fiches: !!r?.k };
  }
  const state = apresState(p, (await endedSlots(db, p.jp_id)).ended(p.slot_id));
  return { state, fiches: fichesFrom(state, p.k) };
}

export function registerApresJp(app, h) {
  const { need, httpError, all, one, run } = h;
  const myId = (c) => c.get('session').subject_id;
  const ateliersOf = (db, jpId) => all(db, `SELECT id, code, title, json_extract(content, '$.emoji') AS emoji FROM jp_ateliers WHERE jp_id = ? AND active = 1 ORDER BY position, code`, jpId);

  // ---------- absent : seule page ouverte tant que l'accès est suspendu ----------
  app.get('/me/absence', need('participant', 'bloque'), async (c) => {
    const p = await rowOf(c.env.DB, myId(c)).catch(() => null);
    if (!isBlocked(p)) return c.json({ blocked: false });
    const slot = await one(c.env.DB, 'SELECT day FROM jp_slots WHERE id = ?', p.slot_id);
    return c.json({ blocked: true, first_name: p.first_name, jp: p.jp_name, day: slot?.day || null, justification: parse(p.justification, null), justified_at: p.justified_at });
  });

  app.post('/me/absence', need('participant', 'bloque'), async (c) => {
    const db = c.env.DB;
    if (!isBlocked(await rowOf(db, myId(c)).catch(() => null))) throw httpError(400, 'Ton accès est de nouveau ouvert : recharge la page.');
    const r = cleanJustification(await c.req.json());
    if (r.errors.length) throw httpError(400, r.errors.join(' '));
    await run(db, 'UPDATE jp_suivi SET justification = ?, justified_at = ? WHERE participant_id = ?', JSON.stringify(r.value), new Date().toISOString(), myId(c));
    return c.json({ ok: true });
  });

  // ---------- présent : son retour, une seule fois, enregistré sans son nom ----------
  app.get('/me/journee/retour', need('participant'), async (c) => {
    const db = c.env.DB;
    const p = await rowOf(db, myId(c)).catch(() => null);
    if (!p) throw httpError(404, 'Le formulaire de retour n\'est pas encore ouvert.');
    return c.json({ state: (await apresOf(db, p.id)).state, jp: p.jp_name, ateliers: await ateliersOf(db, p.jp_id) });
  });

  app.post('/me/journee/retour', need('participant'), async (c) => {
    const db = c.env.DB;
    const p = await rowOf(db, myId(c)).catch(() => null);
    const state = p ? (await apresOf(db, p.id)).state : null;
    if (state === 'rendu') throw httpError(409, 'Ton retour est déjà enregistré.');
    if (state !== 'retour') throw httpError(400, state === 'a_verifier' ? 'Ta présence n\'a pas été enregistrée : préviens les organisateurs.' : 'Le formulaire de retour ouvre à la fin de ta demi-journée.');
    const r = cleanRetour(await c.req.json(), await ateliersOf(db, p.jp_id));
    if (r.missing.length) throw httpError(400, `Il manque une réponse : ${r.missing[0]}.`);
    // une transaction : la condition empêche un double envoi, et rien ne relie les réponses à la personne
    await db.batch([
      db.prepare('INSERT INTO jp_retours (jp_id, slot_id, answers) SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM jp_suivi WHERE participant_id = ? AND retour = 1)')
        .bind(p.jp_id, p.slot_id, JSON.stringify(r.answers), p.id),
      db.prepare('INSERT INTO jp_suivi (participant_id, jp_id, retour, projet) VALUES (?, ?, 1, ?) ON CONFLICT(participant_id) DO UPDATE SET projet = CASE WHEN retour = 1 THEN projet ELSE excluded.projet END, retour = 1')
        .bind(p.id, p.jp_id, r.contact ? 1 : 0),
    ]);
    return c.json({ ok: true });
  });

  // ---------- organisateurs ----------
  // Deux e-mails possibles, chacun une fois par personne : les fiches (présents, excusés) et l'absence (bloqués sans réponse)
  const MAILS = {
    fiches: { kind: 'fiches_jp', targets: fichesTargets, build: (p, x) => fichesMail({ p, ...x, ouvert: p.fiches }) },
    absence: { kind: 'absence_jp', targets: absenceTargets, build: (p, x) => absenceMail({ p, ...x, day: x.E.slots.find((s) => s.id === p.slot_id)?.day }) },
  };
  async function mailTargets(db, id, E, M) {
    const people = await all(db, `${ROW.replace('s.retour,', 's.retour, p.email, p.code,')} WHERE p.jp_id = ? AND p.status != 'annule' ORDER BY p.id`, id);
    const sent = new Set((await all(db, "SELECT DISTINCT ref FROM mail_log WHERE kind = ? AND status = 'sent'", M.kind)).map((r) => r.ref));
    return M.targets(people.map((p) => { const state = apresState(p, E.ended(p.slot_id)); return { ...p, state, fiches: fichesFrom(state, p.k) }; }), sent);
  }
  for (const [name, M] of Object.entries(MAILS)) {
    app.post(`/jp/:id/${name}-mail`, need('admin'), async (c) => {
      const db = c.env.DB;
      const jp = await one(db, 'SELECT id, name FROM jp_days WHERE id = ?', c.req.param('id'));
      if (!jp) throw httpError(404, 'Journée introuvable');
      const E = await endedSlots(db, jp.id);
      const list = await mailTargets(db, jp.id, E, M).catch(() => { throw httpError(409, MISSING); });
      // le nombre confirmé à l'écran doit être celui qui part
      if ((await c.req.json()).n !== list.length) throw httpError(409, 'La liste a changé : recharge la page.');
      if (!list.length) throw httpError(400, 'Tout le monde a déjà reçu cet e-mail.');
      const url = await siteUrl(c.env, db, c);
      return c.json(await sendMails(c.env, db, list.map((p) => M.build(p, { jp, url, E }))));
    });
  }

  app.get('/jp/:id/apres', need('admin'), async (c) => {
    const db = c.env.DB; const id = c.req.param('id');
    const jp = await one(db, 'SELECT id FROM jp_days WHERE id = ?', id);
    if (!jp) throw httpError(404, 'Journée introuvable');
    const people = await all(db, `${ROW.replace('s.retour,', 's.retour, s.projet, p.email, p.phone,')} WHERE p.jp_id = ? AND p.status != 'annule' ORDER BY p.last_name, p.first_name`, id).catch(() => null);
    if (!people) return c.json({ missing_migration: MISSING });
    const [E, ateliers, retours] = await Promise.all([endedSlots(db, id), ateliersOf(db, id), all(db, 'SELECT slot_id, answers FROM jp_retours WHERE jp_id = ? ORDER BY id', id)]);
    const card = (p) => ({ id: p.id, first_name: p.first_name, last_name: p.last_name, email: p.email, phone: p.phone, slot_id: p.slot_id });
    const [mails, absMails] = await Promise.all([mailTargets(db, id, E, MAILS.fiches), mailTargets(db, id, E, MAILS.absence)]);
    return c.json({
      mail: { n: mails.length, retour: mails.filter((p) => !p.fiches).length, ready: mailReady(c.env), absence: absMails.length },
      slots: E.slots.map((s) => ({ id: s.id, day: s.day, start_time: s.start_time, ended: s.ended, team: Object.fromEntries(ateliers.map((a) => [a.id, atelierTeam(parse(s.animators, {}), a.code).names])) })),
      ateliers,
      // seulement ceux dont la demi-journée est finie : les autres peuvent encore venir
      absents: people.filter((p) => !p.checked_in_at && E.ended(p.slot_id)).map((p) => ({ ...card(p), absence: p.absence || null, justification: parse(p.justification, null), justified_at: p.justified_at })),
      presents: people.filter((p) => p.checked_in_at && E.ended(p.slot_id)).length,
      retours: retours.map((r) => ({ slot_id: r.slot_id, answers: parse(r.answers, {}) })),
      projet: people.filter((p) => p.projet).map(card),
    });
  });

  // Bloquer, excuser, ou revenir à « à décider » (null). Toujours sur une décision de l'équipe, jamais tout seul.
  app.post('/jp/:id/absences', need('admin'), async (c) => {
    const db = c.env.DB; const id = Number(c.req.param('id'));
    const { ids, absence } = await c.req.json();
    if (![null, 'bloque', 'excuse'].includes(absence)) throw httpError(400, 'Décision inconnue');
    const want = new Set((Array.isArray(ids) ? ids : []).map(Number));
    const people = await all(db, `${ROW} WHERE p.jp_id = ? AND p.status != 'annule'`, id).catch(() => { throw httpError(409, MISSING); });
    const E = await endedSlots(db, id);
    const ok = people.filter((p) => want.has(p.id) && !p.checked_in_at && E.ended(p.slot_id));
    if (!want.size || ok.length !== want.size) throw httpError(409, 'La liste des absents a changé : recharge la page.');
    await db.batch(ok.map((p) => db.prepare('INSERT INTO jp_suivi (participant_id, jp_id, absence) VALUES (?, ?, ?) ON CONFLICT(participant_id) DO UPDATE SET absence = excluded.absence').bind(p.id, id, absence)));
    return c.json({ ok: true, n: ok.length });
  });
}
