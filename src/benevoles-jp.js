// Bénévoles des journées procédure : accueil, logistique, photos… Les organisateurs nomment les postes comme ils veulent
// et fixent, pour chaque journée, combien il en faut par demi-journée (jp_days.benevole_posts : [{ id, name, count }]).
// Chacun s'inscrit par un lien public (ses demi-journées, les postes qui lui plaisent) ; les organisateurs le placent ensuite
// sur un poste par créneau. Le placement est gardé sur la ligne du bénévole : assign = { <id du créneau>: <id du poste> }.
import { layout, sendMails } from './mail.js';
import { loadPlace } from './voeux-jp.js';
import { cleanPosts, tidySlots } from '../public/js/jp-shared.js';

const half = (t) => (String(t || '') < '12:00' ? 'matin' : 'après-midi');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const longDay = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' });
const MISSING = 'La table des bénévoles n\'existe pas encore : il faut coller la migration 0017 dans la console D1 (voir État du système).';

// Lien d'invitation du groupe WhatsApp des bénévoles : dans settings, donc sans migration. Il ne sort que dans l'e-mail
// des bénévoles placés, jamais dans le formulaire public ni dans la confirmation d'inscription.
export const whatsappKey = (id) => `jp_benevoles_whatsapp:${Number(id)}`;
async function loadWhatsapp(db, id) {
  const r = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(whatsappKey(id)).first();
  return r?.value || '';
}
// Rend le lien propre, '' si le champ est vide, null si ce n'est pas une invitation de groupe WhatsApp
export function cleanWhatsapp(v) {
  const t = String(v || '').trim();
  if (!t) return '';
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    return u.hostname === 'chat.whatsapp.com' && /^\/(invite\/)?[\w-]{10,60}\/?$/.test(u.pathname) ? `https://chat.whatsapp.com${u.pathname}` : null;
  } catch { return null; }
}

// L'e-mail d'un bénévole placé : ses postes, les horaires, le lieu et le groupe WhatsApp (s'ils sont remplis)
export function posteMail(jp, place, p, mine, whatsapp = '') {
  return { kind: 'benevole_jp_planning', ref: `jp${jp.id}`, to: p.email, name: `${p.first_name} ${p.last_name}`,
    subject: `Ton poste aux ${jp.name}`,
    html: layout({ title: `Bonjour ${p.first_name}`, intro: `Merci de venir aider aux <b>${esc(jp.name)}</b>. Voici où on t'attend :`,
      rows: [...mine.map(({ s, post }) => [`${longDay(s.day)}, ${s.half}`, `${esc(post.name)}<br><span style="font-weight:normal;font-size:13px">début à ${esc(s.start_time.replace(':', ' h '))}</span>`]),
        ...(place ? [['Lieu', esc(place)]] : [])],
      button: whatsapp ? { url: whatsapp, label: 'Rejoindre le groupe WhatsApp' } : null,
      after: 'Arrive une demi-heure avant le début : on t\'explique ton poste sur place.' }) };
}

export function registerJpBenevoles(app, h) {
  const { need, httpError, all, one, run, parse } = h;
  const ip = (c) => c.req.header('CF-Connecting-IP') || 'local';

  async function context(db, id) {
    const jp = await one(db, 'SELECT * FROM jp_days WHERE id = ?', id);
    if (!jp) throw httpError(404, 'Journée introuvable');
    const slots = await all(db, 'SELECT id, day, start_time FROM jp_slots WHERE jp_id = ? ORDER BY day, start_time', jp.id);
    return { jp, slots: tidySlots(slots).map((s) => ({ ...s, half: half(s.start_time) })), posts: cleanPosts(parse(jp.benevole_posts, [])) };
  }
  const row = (r) => ({ ...r, slots: parse(r.slots, []), posts: parse(r.posts, []), assign: parse(r.assign, {}) });

  // ---------- public ----------
  app.get('/public/jp/:id/benevoles', async (c) => {
    const { jp, slots, posts } = await context(c.env.DB, c.req.param('id'));
    return c.json({ id: jp.id, name: jp.name, open: !!jp.benevoles_open && posts.length > 0, slots, posts: posts.map((p) => ({ id: p.id, name: p.name })) });
  });

  app.post('/public/jp/:id/benevoles', async (c) => {
    const db = c.env.DB;
    const { jp, slots, posts } = await context(db, c.req.param('id'));
    if (!jp.benevoles_open || !posts.length) throw httpError(400, 'Les inscriptions des bénévoles ne sont pas ouvertes.');
    const recent = await one(db, "SELECT COUNT(*) AS n FROM login_failures WHERE ip = ? AND role = 'benevole_jp' AND at > datetime('now', '-1 hour')", ip(c));
    if (recent.n >= 20) throw httpError(429, 'Trop d\'inscriptions depuis cette connexion : réessaie dans une heure.');
    const b = await c.req.json();
    const t = (v, n = 120) => String(v || '').trim().slice(0, n);
    const email = t(b.email, 160).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, 'Adresse e-mail invalide.');
    if (!t(b.first_name) || !t(b.last_name)) throw httpError(400, 'Indique ton nom et ton prénom.');
    const okSlots = new Set(slots.map((s) => s.id));
    const chosen = [...new Set((Array.isArray(b.slots) ? b.slots : []).map(Number).filter((x) => okSlots.has(x)))];
    if (!chosen.length) throw httpError(400, 'Coche au moins une demi-journée.');
    const okPosts = new Set([...posts.map((p) => p.id), 'any']);
    const wishes = [...new Set((Array.isArray(b.posts) ? b.posts : []).map(String).filter((x) => okPosts.has(x)))];
    if (!wishes.length) throw httpError(400, 'Coche au moins un poste, ou « Peu importe ».');
    const prev = await one(db, 'SELECT id FROM jp_benevoles WHERE jp_id = ? AND email = ?', jp.id, email).catch(() => { throw httpError(503, 'Les inscriptions des bénévoles ne sont pas encore prêtes.'); });
    await db.batch([
      db.prepare(`INSERT INTO jp_benevoles (jp_id, email, first_name, last_name, phone, year, slots, posts, note) VALUES (?,?,?,?,?,?,?,?,?)
        ON CONFLICT(jp_id, email) DO UPDATE SET first_name = excluded.first_name, last_name = excluded.last_name, phone = COALESCE(excluded.phone, phone),
        year = excluded.year, slots = excluded.slots, posts = excluded.posts, note = excluded.note, updated_at = datetime('now')`)
        .bind(jp.id, email, t(b.first_name), t(b.last_name), t(b.phone, 30) || null, t(b.year, 60) || null, JSON.stringify(chosen), JSON.stringify(wishes), t(b.note, 600) || null),
      db.prepare("INSERT INTO login_failures (ip, role) VALUES (?, 'benevole_jp')").bind(ip(c)),
    ]);
    const slotLabel = (id) => { const s = slots.find((x) => x.id === id); return `${longDay(s.day)}, ${s.half}`; };
    const postLabel = (id) => (id === 'any' ? 'Peu importe' : posts.find((p) => p.id === id)?.name || id);
    const msg = {
      kind: 'benevole_jp_inscription', ref: `jp${jp.id}`, to: email, name: `${t(b.first_name)} ${t(b.last_name)}`,
      subject: `${prev ? 'Ta réponse est mise à jour' : 'Merci'} : ${jp.name}`,
      html: layout({ title: prev ? 'Ta réponse est mise à jour' : `Merci ${t(b.first_name)} !`,
        intro: `On a bien noté ta proposition d'aider aux <b>${esc(jp.name)}</b>. On te recontacte pour te dire ton poste et l'heure à laquelle on t'attend.`,
        rows: [['Demi-journées', chosen.map((x) => esc(slotLabel(x))).join('<br>')], ['Postes', wishes.map((x) => esc(postLabel(x))).join(', ')]],
        after: 'Pour changer tes disponibilités, il suffit de renvoyer le formulaire avec la même adresse e-mail.' }),
    };
    const send = sendMails(c.env, db, [msg]).catch(() => {});
    try { c.executionCtx.waitUntil(send); } catch { await send; }
    return c.json({ ok: true, updated: !!prev });
  });

  // ---------- organisateurs ----------
  app.get('/jp/:id/benevoles', need('admin'), async (c) => {
    const db = c.env.DB;
    const jp = await one(db, 'SELECT * FROM jp_days WHERE id = ?', c.req.param('id'));
    if (!jp) throw httpError(404, 'Journée introuvable');
    const rows = await all(db, 'SELECT * FROM jp_benevoles WHERE jp_id = ? ORDER BY last_name, first_name', jp.id).catch(() => null);
    if (rows === null || !('benevole_posts' in jp)) return c.json({ rows: [], posts: [], open: false, missing_migration: true });
    return c.json({ rows: rows.map(row), posts: cleanPosts(parse(jp.benevole_posts, [])), open: !!jp.benevoles_open, whatsapp: await loadWhatsapp(db, jp.id) });
  });

  app.put('/jp/:id/benevoles/whatsapp', need('admin'), async (c) => {
    const db = c.env.DB;
    const { jp } = await context(db, c.req.param('id'));
    const url = cleanWhatsapp((await c.req.json()).url);
    if (url === null) throw httpError(400, 'Ce n\'est pas un lien de groupe WhatsApp : il doit commencer par https://chat.whatsapp.com/');
    if (url) await run(db, 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', whatsappKey(jp.id), url);
    else await run(db, 'DELETE FROM settings WHERE key = ?', whatsappKey(jp.id));
    return c.json({ ok: true, url });
  });

  // Les postes de la journée : nom libre et nombre voulu par demi-journée. Un poste retiré libère ceux qui y étaient placés.
  app.put('/jp/:id/benevoles/posts', need('admin'), async (c) => {
    const db = c.env.DB;
    const { jp } = await context(db, c.req.param('id'));
    const b = await c.req.json();
    const posts = cleanPosts(b.posts);
    await run(db, 'UPDATE jp_days SET benevole_posts = ? WHERE id = ?', JSON.stringify(posts), jp.id)
      .catch((e) => { throw httpError(/no such column/.test(String(e)) ? 503 : 400, /no such column/.test(String(e)) ? MISSING : 'Enregistrement impossible.'); });
    const keep = new Set(posts.map((p) => p.id));
    const rows = await all(db, 'SELECT id, assign FROM jp_benevoles WHERE jp_id = ?', jp.id).catch(() => []);
    const fixes = rows.map((r) => { const a = parse(r.assign, {}); const next = Object.fromEntries(Object.entries(a).filter(([, p]) => keep.has(p)));
      return Object.keys(next).length === Object.keys(a).length ? null : db.prepare('UPDATE jp_benevoles SET assign = ? WHERE id = ?').bind(JSON.stringify(next), r.id); }).filter(Boolean);
    if (fixes.length) await db.batch(fixes);
    return c.json({ ok: true, posts });
  });

  // Placer un bénévole sur un poste pour un créneau (post_id vide : le retirer du créneau)
  app.patch('/jp-benevoles/:id', need('admin'), async (c) => {
    const db = c.env.DB;
    const r = await one(db, 'SELECT * FROM jp_benevoles WHERE id = ?', c.req.param('id'));
    if (!r) throw httpError(404, 'Bénévole introuvable');
    const { slots, posts } = await context(db, r.jp_id);
    const b = await c.req.json();
    const slot = slots.find((s) => s.id === Number(b.slot_id));
    if (!slot) throw httpError(400, 'Créneau inconnu.');
    const assign = parse(r.assign, {});
    if (b.post_id) {
      if (!posts.some((p) => p.id === String(b.post_id))) throw httpError(400, 'Poste inconnu.');
      assign[slot.id] = String(b.post_id);
    } else delete assign[slot.id];
    await run(db, "UPDATE jp_benevoles SET assign = ?, updated_at = datetime('now') WHERE id = ?", JSON.stringify(assign), r.id);
    return c.json({ ok: true, assign });
  });

  app.delete('/jp-benevoles/:id', need('admin'), async (c) => {
    await run(c.env.DB, 'DELETE FROM jp_benevoles WHERE id = ?', c.req.param('id'));
    return c.json({ ok: true });
  });

  // Prévenir chaque bénévole placé : son poste, le jour et l'heure
  app.post('/jp/:id/benevoles/notify', need('admin'), async (c) => {
    const db = c.env.DB;
    const { jp, slots, posts } = await context(db, c.req.param('id'));
    const people = (await all(db, 'SELECT * FROM jp_benevoles WHERE jp_id = ?', jp.id)).map(row);
    const [place, whatsapp] = await Promise.all([loadPlace(db, jp.id), loadWhatsapp(db, jp.id)]);
    const msgs = [];
    for (const p of people) {
      const mine = slots.map((s) => ({ s, post: posts.find((x) => x.id === p.assign[s.id]) })).filter((x) => x.post);
      if (!mine.length) continue;
      msgs.push(posteMail(jp, place, p, mine, whatsapp));
    }
    if (!msgs.length) throw httpError(400, 'Personne n\'est encore placé sur un poste.');
    const r = await sendMails(c.env, db, msgs);
    return c.json({ ...r, total: msgs.length });
  });
}
