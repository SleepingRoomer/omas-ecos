// Liens courts à partager : https://inesomas.fr/jp26 plutôt que https://inesomas.fr/#/intervenant/3.
// Les organisateurs choisissent le mot (onglet Intervenants d'une journée procédure, onglet Bénévoles d'une session).
// Gardés dans settings.short_links : { "jp26": { target: "#/intervenant/3", title, description } }.
// Une page légère répond au lien court : titre, description et image pour l'aperçu dans WhatsApp, Instagram, Messenger…,
// puis elle ouvre aussitôt la bonne page d'INES. Un ancien lien court reste valable tant qu'on ne le retire pas.

export const RESERVED = ['api', 'js', 'css', 'img', 'fonts', 'fiches', 'sw', 'index', 'admin', 'www', 'confidentialite', 'login', 'inesomas'];
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,39}$/;
export const TARGET_RE = /^#\/(intervenant|evaluateur|benevole|benevole-jp)\/(\d+)$/;

export function cleanSlug(s) {
  const v = String(s || '').trim().toLowerCase().replace(/^\/+|\/+$/g, '');
  return SLUG_RE.test(v) && !RESERVED.includes(v) ? v : null;
}

async function readLinks(db) {
  const r = await db.prepare("SELECT value FROM settings WHERE key = 'short_links'").first().catch(() => null);
  try { return JSON.parse(r?.value || '{}') || {}; } catch { return {}; }
}
async function writeLinks(db, links) {
  await db.prepare("INSERT INTO settings (key, value) VALUES ('short_links', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(links)).run();
}

// Titre et description de l'aperçu, d'après la page visée
async function describe(db, target) {
  const [, kind, id] = target.match(TARGET_RE);
  if (kind === 'intervenant') {
    const jp = await db.prepare('SELECT name FROM jp_days WHERE id = ?').bind(id).first();
    if (!jp) return null;
    const name = /^journ[ée]es? /i.test(jp.name) ? jp.name.charAt(0).toLowerCase() + jp.name.slice(1) : jp.name;
    return { title: `Intervenir aux ${name}`, description: 'Internes, docteurs juniors, CCA : anime un atelier de gestes pour les externes, sur la demi-journée de ton choix. Inscription en deux minutes.' };
  }
  if (kind === 'benevole-jp') {
    const jp = await db.prepare('SELECT name FROM jp_days WHERE id = ?').bind(id).first();
    if (!jp) return null;
    const name = /^journ[ée]es? /i.test(jp.name) ? jp.name.charAt(0).toLowerCase() + jp.name.slice(1) : jp.name;
    return { title: `Devenir bénévole aux ${name}`, description: 'Accueil, logistique, coup de main : rejoins l\'équipe des journées procédure d\'OMAS Externat, sur la demi-journée de ton choix. Inscription en deux minutes.' };
  }
  const ex = await db.prepare('SELECT name FROM exams WHERE id = ?').bind(id).first();
  if (!ex) return null;
  return kind === 'evaluateur'
    ? { title: `Devenir évaluateur · ${ex.name}`, description: 'Médecins et internes : notez une station des ECOS blancs d\'OMAS Externat, sur votre téléphone. Inscription en deux minutes.' }
    : { title: `Devenir bénévole · ${ex.name}`, description: 'Patient standardisé, logistique ou évaluateur : rejoins l\'équipe des ECOS blancs d\'OMAS Externat.' };
}

export function registerLinks(app, h) {
  const { need, httpError } = h;

  app.get('/short-links', need('admin'), async (c) => {
    const links = await readLinks(c.env.DB);
    const target = c.req.query('target');
    const rows = Object.entries(links).map(([slug, v]) => ({ slug, ...v })).filter((r) => !target || r.target === target);
    return c.json({ rows });
  });

  app.put('/short-links/:slug', need('admin'), async (c) => {
    const db = c.env.DB;
    const slug = cleanSlug(c.req.param('slug'));
    if (!slug) throw httpError(400, 'Le lien court prend de 2 à 40 lettres minuscules, chiffres ou tirets (par exemple jp26), et certains mots sont réservés.');
    const { target } = await c.req.json();
    if (!TARGET_RE.test(String(target || ''))) throw httpError(400, 'Page visée inconnue.');
    const links = await readLinks(db);
    if (links[slug] && links[slug].target !== target) throw httpError(409, `« ${slug} » sert déjà pour un autre lien. Choisis un autre mot.`);
    const d = await describe(db, target);
    if (!d) throw httpError(404, 'Journée ou session introuvable.');
    links[slug] = { target, ...d, created_at: links[slug]?.created_at || new Date().toISOString() };
    await writeLinks(db, links);
    return c.json({ slug, ...links[slug] });
  });

  app.delete('/short-links/:slug', need('admin'), async (c) => {
    const links = await readLinks(c.env.DB);
    delete links[String(c.req.param('slug')).toLowerCase()];
    await writeLinks(c.env.DB, links);
    return c.json({ ok: true });
  });
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

// La page servie à https://inesomas.fr/<mot> : aperçu pour les réseaux, puis direction INES
export function linkPage(origin, slug, link) {
  const dest = `/${link.target}`;
  const html = `<!DOCTYPE html>
<html lang="fr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(link.title)} · INES</title>
<meta name="description" content="${esc(link.description)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="INES · OMAS Externat"><meta property="og:locale" content="fr_FR">
<meta property="og:title" content="${esc(link.title)}"><meta property="og:description" content="${esc(link.description)}">
<meta property="og:url" content="${esc(`${origin}/${slug}`)}">
<meta property="og:image" content="${esc(`${origin}/img/partage.png`)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="INES, par OMAS Externat : ECOS blancs et journées procédure">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0;url=${esc(dest)}">
<link rel="icon" href="/img/ines-icon.svg" type="image/svg+xml"><meta name="theme-color" content="#2d2f84">
<style>body{font-family:system-ui,sans-serif;color:#191a3f;display:grid;place-items:center;min-height:90vh;margin:0}a{color:#2d2f84;font-weight:700}</style>
</head><body><p><a href="${esc(dest)}">Ouvrir INES</a></p></body></html>`;
  return new Response(html, { headers: {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'public, max-age=300',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  } });
}

// Un chemin d'un seul mot (/jp26) : la page du lien court s'il existe, sinon null (l'appli s'ouvre normalement)
export async function shortLinkResponse(request, env) {
  if (!['GET', 'HEAD'].includes(request.method)) return null;
  const url = new URL(request.url);
  const m = url.pathname.match(/^\/([A-Za-z0-9-]{2,40})\/?$/);
  const slug = m && cleanSlug(m[1]);
  if (!slug) return null;
  const link = (await readLinks(env.DB))[slug];
  return link ? linkPage(url.origin, slug, link) : null;
}
