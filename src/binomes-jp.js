// Binômes des journées procédure : après la publication des créneaux, un inscrit donne son code à un ami du même créneau ;
// si l'ami accepte, ils sont placés dans le même groupe. Deux personnes au plus, jusqu'à la date limite ou la formation des groupes.
// Réglages dans settings (clé `jp_duos:<id>`), binômes dans jp_duos (migration 0020). États : open (code en attente),
// done (accepté), cancelled (code retiré), broken (binôme annulé : l'un l'a demandé ou ils n'ont plus le même créneau).
import { layout, sendMails, siteUrl, getSettings } from './mail.js';
import { loadWishRules } from './voeux-jp.js';
import { openRequests, logClosed } from './demandes-jp.js';
import { jpSlotVisible, cleanDuoRules, jpDuoWindow } from '../public/js/jp-shared.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const MISSING = 'Les binômes ne sont pas encore prêts : il faut coller la migration 0020 dans la console D1 (voir État du système).';
const parse = (t, d) => { try { return JSON.parse(t) ?? d; } catch { return d; } };
const ready = (db) => db.prepare('SELECT id FROM jp_duos LIMIT 1').first().then(() => true, () => false);
const rowsOf = async (db, q, ...v) => (await db.prepare(q).bind(...v).all()).results;

// Annule les binômes qui ne tiennent plus (créneaux différents, inscription annulée, ou `gone` : inscrit sur le point d'être
// supprimé). `movers` : ceux dont le changement vient d'avoir lieu ; leur binôme, et lui seul, est prévenu par e-mail.
// Rend les binômes encore valables. Ne bloque jamais l'action en cours (table absente avant la migration 0020).
export async function syncDuos(c, jpId, movers = [], gone = null) {
  const db = c.env.DB;
  try {
    const duos = await rowsOf(db, `SELECT d.id, d.participant_id AS a, d.partner_id AS b, x.slot_id AS sa, y.slot_id AS sb, x.status AS ta, y.status AS tb
      FROM jp_duos d JOIN jp_participants x ON x.id = d.participant_id JOIN jp_participants y ON y.id = d.partner_id WHERE d.jp_id = ? AND d.status = 'done'`, jpId);
    const bad = duos.filter((d) => !d.sa || d.sa !== d.sb || d.ta === 'annule' || d.tb === 'annule' || (gone && [d.a, d.b].includes(gone)));
    if (bad.length) {
      await db.batch(bad.map((d) => db.prepare("UPDATE jp_duos SET status = 'broken' WHERE id = ?").bind(d.id)));
      for (const d of bad) {
        const left = d.ta === 'annule' || d.tb === 'annule' || (gone && [d.a, d.b].includes(gone));
        const mover = [d.a, d.b].filter((x) => movers.includes(x));
        await logClosed(db, 'duo', [d.id], left ? 'inscription_annulee' : 'creneaux_differents', mover.length === 1 ? mover[0] : null);
      }
      const tell = bad.filter((d) => movers.includes(d.a) !== movers.includes(d.b)).map((d) => (movers.includes(d.a) ? d.b : d.a));
      if (tell.length) later(c, tellBroken(c, jpId, tell));
    }
    return duos.filter((d) => !bad.includes(d)).map((d) => [d.a, d.b]);
  } catch (e) { console.error('binômes', e.message); return []; }
}
function later(c, p) { const q = p.catch((e) => console.error('e-mail binôme', e)); try { c.executionCtx.waitUntil(q); } catch { /* hors requête : l'envoi suit son cours */ } }

async function tellBroken(c, jpId, ids) {
  const db = c.env.DB;
  if (!(await getSettings(db)).auto_swap || !jpSlotVisible(await loadWishRules(db, jpId))) return;
  const [jp, people, url] = await Promise.all([db.prepare('SELECT name FROM jp_days WHERE id = ?').bind(jpId).first(),
    rowsOf(db, `SELECT * FROM jp_participants WHERE status != 'annule' AND id IN (${ids.map(() => '?').join(',')})`, ...ids), siteUrl(c.env, db, c)]);
  if (people.length) await sendMails(c.env, db, people.map((p) => ({ kind: 'binome_jp', ref: `jpp${p.id}`, to: p.email, name: `${p.first_name} ${p.last_name}`,
    subject: `Ton binôme est annulé : ${jp.name}`,
    html: layout({ title: 'Ton binôme est annulé', intro: `Pour <b>${esc(jp.name)}</b>, ton binôme a changé de créneau, annulé son inscription ou retiré le binôme.`,
      button: { url: `${url}/#/?role=etudiant&code=${encodeURIComponent(p.code)}`, label: 'Ouvrir mon espace' },
      after: 'Ta place et ton créneau ne changent pas. Tu peux former un autre binôme depuis ton espace tant que les groupes ne sont pas formés.' }) })));
}

export function registerJpDuos(app, h) {
  const { need, httpError, all, one, run, genCode } = h;
  const key = (id) => `jp_duos:${Number(id)}`;
  const loadRules = async (db, id) => cleanDuoRules(parse((await one(db, 'SELECT value FROM settings WHERE key = ?', key(id)))?.value, null));

  // ---------- organisateurs ----------
  app.get('/jp/:id/binomes', need('admin'), async (c) => {
    const db = c.env.DB; const id = Number(c.req.param('id'));
    const rules = await loadRules(db, id);
    if (!await ready(db)) return c.json({ rules, missing_migration: true });
    await syncDuos(c, id);
    const rows = await all(db, `SELECT d.id, x.first_name || ' ' || x.last_name AS a, y.first_name || ' ' || y.last_name AS b, x.slot_id, x.group_no AS ga, y.group_no AS gb
      FROM jp_duos d JOIN jp_participants x ON x.id = d.participant_id JOIN jp_participants y ON y.id = d.partner_id
      WHERE d.jp_id = ? AND d.status = 'done' ORDER BY x.slot_id, x.last_name`, id);
    const open = await one(db, "SELECT COUNT(*) AS n FROM jp_duos WHERE jp_id = ? AND status = 'open'", id);
    return c.json({ rules, visible: jpSlotVisible(await loadWishRules(db, id)), pending: open.n, rows: rows.map(({ ga, gb, ...r }) => ({ ...r, group: ga && ga === gb ? ga : null })) });
  });
  app.put('/jp/:id/binomes', need('admin'), async (c) => {
    const db = c.env.DB; const id = c.req.param('id');
    if (!await one(db, 'SELECT id FROM jp_days WHERE id = ?', id)) throw httpError(404, 'Journée introuvable');
    if (!await ready(db)) throw httpError(400, MISSING);
    const rules = cleanDuoRules({ ...await loadRules(db, id), ...await c.req.json() });
    if (rules.open && !rules.until) throw httpError(400, 'Choisis une date limite.');
    await run(db, 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key(id), JSON.stringify(rules));
    return c.json({ rules });
  });

  // ---------- espace de l'inscrit ----------
  async function me(c) {
    const db = c.env.DB;
    const p = await one(db, 'SELECT * FROM jp_participants WHERE id = ?', c.get('session').subject_id);
    if (!p || p.status === 'annule') throw httpError(400, 'Inscription annulée.');
    if (!await ready(db)) return { db, p, rules: cleanDuoRules(null), win: jpDuoWindow(null, false, p) };
    const [rules, wishRules] = await Promise.all([loadRules(db, p.jp_id), loadWishRules(db, p.jp_id)]);
    return { db, p, rules, win: jpDuoWindow(rules, jpSlotVisible(wishRules), p) };
  }
  const mustOpen = (ctx) => { if (!ctx.win.ok) throw httpError(400, ctx.win.why); };
  const current = (db, id) => one(db, "SELECT id, participant_id, partner_id FROM jp_duos WHERE status = 'done' AND (participant_id = ? OR partner_id = ?)", id, id);

  app.get('/me/journee/binome', need('participant'), async (c) => {
    const { db, p, rules, win } = await me(c);
    if (!rules.open) return c.json({ enabled: false });
    if (jpSlotVisible(await loadWishRules(db, p.jp_id))) await syncDuos(c, p.jp_id);
    const duo = await current(db, p.id);
    const mate = duo ? await one(db, 'SELECT first_name, last_name, group_no FROM jp_participants WHERE id = ?', duo.participant_id === p.id ? duo.partner_id : duo.participant_id) : null;
    const [mine, last] = duo ? [] : await Promise.all([
      one(db, "SELECT code FROM jp_duos WHERE participant_id = ? AND status = 'open'", p.id),
      one(db, "SELECT status FROM jp_duos WHERE status IN ('done', 'broken') AND (participant_id = ? OR partner_id = ?) ORDER BY done_at DESC, id DESC LIMIT 1", p.id, p.id)]);
    return c.json({ enabled: true, open: win.ok, why: win.why || null, until: rules.until, code: mine?.code || null, broken: last?.status === 'broken',
      mate: mate ? { name: `${mate.first_name} ${mate.last_name}`, together: !!p.group_no && p.group_no === mate.group_no } : null });
  });

  app.post('/me/journee/binome', need('participant'), async (c) => {
    const ctx = await me(c); const { db, p } = ctx;
    mustOpen(ctx);
    if (await current(db, p.id)) throw httpError(400, 'Tu as déjà un binôme.');
    const had = await one(db, "SELECT code FROM jp_duos WHERE participant_id = ? AND status = 'open'", p.id);
    if (had) return c.json({ code: had.code });
    let code;
    for (let i = 0; i < 10; i++) { code = genCode(6); if (!await one(db, 'SELECT 1 FROM jp_duos WHERE code = ?', code)) break; }
    await run(db, 'INSERT INTO jp_duos (jp_id, participant_id, code) VALUES (?,?,?)', p.jp_id, p.id, code);
    return c.json({ code });
  });

  // Retire mon code en attente, ou annule mon binôme (l'autre est prévenu)
  app.delete('/me/journee/binome', need('participant'), async (c) => {
    const ctx = await me(c); const { db, p } = ctx;
    mustOpen(ctx);
    const duo = await current(db, p.id);
    if (duo) {
      await run(db, "UPDATE jp_duos SET status = 'broken' WHERE id = ?", duo.id);
      await logClosed(db, 'duo', [duo.id], 'annule', p.id);
      later(c, tellBroken(c, p.jp_id, [duo.participant_id === p.id ? duo.partner_id : duo.participant_id]));
    }
    const before = await openRequests(db, 'duo', { ids: [p.id] });
    await run(db, "UPDATE jp_duos SET status = 'cancelled' WHERE participant_id = ? AND status = 'open'", p.id);
    await logClosed(db, 'duo', before, 'retiree', p.id);
    return c.json({ ok: true });
  });

  async function offerFor(ctx, code) {
    const { db, p } = ctx;
    mustOpen(ctx);
    if (await current(db, p.id)) throw httpError(400, 'Tu as déjà un binôme.');
    const o = await one(db, `SELECT d.id, x.id AS owner_id, x.first_name, x.slot_id, x.group_no FROM jp_duos d JOIN jp_participants x ON x.id = d.participant_id
      WHERE d.code = ? AND d.jp_id = ? AND d.status = 'open' AND x.status != 'annule'`, String(code || '').toUpperCase().trim(), p.jp_id);
    if (!o) throw httpError(404, 'Ce code n\'existe pas ou n\'est plus valable.');
    if (o.owner_id === p.id) throw httpError(400, 'C\'est ton propre code : donne-le à ton ami.');
    if (o.slot_id !== p.slot_id) throw httpError(400, 'Vous n\'êtes pas sur le même créneau. Si les échanges sont ouverts, l\'un de vous peut d\'abord échanger le sien.');
    if (o.group_no) throw httpError(400, 'Les groupes sont déjà formés.');
    return o;
  }
  app.get('/me/journee/binome/:code', need('participant'), async (c) => c.json({ first_name: (await offerFor(await me(c), c.req.param('code'))).first_name }));

  app.post('/me/journee/binome/accept', need('participant'), async (c) => {
    const ctx = await me(c); const { db, p } = ctx;
    const o = await offerFor(ctx, (await c.req.json()).code);
    // Une seule transaction : le code n'est pris que si rien n'a changé et si aucun des deux n'a déjà un binôme
    const before = await openRequests(db, 'duo', { ids: [p.id, o.owner_id] });
    const [claim] = await db.batch([
      db.prepare(`UPDATE jp_duos SET status = 'done', partner_id = ?, done_at = datetime('now') WHERE id = ? AND status = 'open'
        AND (SELECT COUNT(*) FROM jp_participants WHERE id IN (?, ?) AND slot_id = ? AND group_no IS NULL AND status != 'annule') = 2
        AND NOT EXISTS (SELECT 1 FROM jp_duos z WHERE z.status = 'done' AND (z.participant_id IN (?, ?) OR z.partner_id IN (?, ?)))`)
        .bind(p.id, o.id, p.id, o.owner_id, p.slot_id, p.id, o.owner_id, p.id, o.owner_id),
      db.prepare(`UPDATE jp_duos SET status = 'cancelled' WHERE status = 'open' AND participant_id IN (?, ?)
        AND EXISTS (SELECT 1 FROM jp_duos z WHERE z.id = ? AND z.status = 'done' AND z.partner_id = ?)`).bind(p.id, o.owner_id, o.id, p.id),
    ]);
    if (!claim.meta.changes) throw httpError(409, 'Trop tard : ce code vient de changer. Recharge la page.');
    await logClosed(db, 'duo', before, 'autre_binome', p.id);
    return c.json({ ok: true });
  });
}
