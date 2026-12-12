// Vidéos des stations, gardées dans R2 (binding MEDIA, bucket « omas-ecos-videos ») : une ligne D1 ne dépasse pas 2 Mo.
// La ligne de station_files garde le nom, le type, la taille et la clé R2 (colonne r2_key, migration 0016) ; data reste vide.
// Une station reprise depuis la banque partage la même vidéo : on ne supprime donc rien dans R2 à la volée,
// c'est le ménage de la nuit qui retire les vidéos que plus aucune ligne ne cite.

export const VIDEO_MIMES = ['video/mp4', 'video/quicktime', 'video/webm'];
// Cloudflare refuse les envois de plus de 100 Mo avec la formule gratuite
export const MAX_VIDEO = 95 * 1024 * 1024;

const httpError = (status, message) => Object.assign(new Error(message), { status });

// MP4 et MOV : « ftyp » (ou un atome QuickTime ancien) à l'octet 4 ; WebM : en-tête EBML
function looksLikeVideo(mime, head) {
  if (head.length < 12) return false;
  if (mime === 'video/webm') return head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
  const atom = String.fromCharCode(...head.slice(4, 8));
  return atom === 'ftyp' || (mime === 'video/quicktime' && ['moov', 'mdat', 'wide', 'free', 'skip', 'pnot'].includes(atom));
}

// Reçoit la vidéo en flux et l'écrit dans R2 sans la garder en mémoire. Renvoie la clé et la taille.
export async function putVideo(env, stationId, req, mime) {
  if (!env.MEDIA) throw httpError(503, 'Le stockage des vidéos n\'est pas encore activé (voir État du système).');
  const size = Number(req.headers.get('Content-Length'));
  if (!size) throw httpError(411, 'Taille de la vidéo inconnue : renvoie le fichier.');
  if (size > MAX_VIDEO) throw httpError(413, `Vidéo trop lourde (${Math.round(MAX_VIDEO / 1048576)} Mo au plus). Raccourcis-la ou réduis sa qualité (720p suffit sur une tablette).`);
  if (!req.body) throw httpError(400, 'Fichier vide');
  const reader = req.body.getReader();
  // les premiers octets d'abord, pour vérifier que c'est bien une vidéo
  let first = new Uint8Array(0);
  while (first.length < 12) {
    const { value, done } = await reader.read();
    if (done) break;
    const next = new Uint8Array(first.length + value.length); next.set(first); next.set(value, first.length); first = next;
  }
  if (!looksLikeVideo(mime, first)) { reader.cancel().catch(() => {}); throw httpError(400, 'Le contenu du fichier ne correspond pas à une vidéo MP4, MOV ou WebM.'); }
  const key = `stations/${stationId}/${crypto.randomUUID()}`;
  const { readable, writable } = new FixedLengthStream(size);
  const put = env.MEDIA.put(key, readable, { httpMetadata: { contentType: mime } });
  const w = writable.getWriter();
  try {
    await w.write(first);
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      await w.write(value);
    }
    await w.close();
    await put;
  } catch (e) {
    w.abort(e).catch(() => {});
    await put.catch(() => {});
    await env.MEDIA.delete(key).catch(() => {});
    throw httpError(400, 'La vidéo n\'est pas arrivée en entier. Réessaie, de préférence en wifi.');
  }
  return { key, size };
}

// Lecture, avec les requêtes partielles (Range) dont les navigateurs ont besoin pour avancer dans la vidéo
export async function serveVideo(env, f, req) {
  if (!env.MEDIA) throw httpError(503, 'Le stockage des vidéos n\'est pas activé.');
  const range = req.headers.get('Range');
  const obj = await env.MEDIA.get(f.r2_key, range ? { range: req.headers } : {});
  if (!obj) throw httpError(404, 'Vidéo introuvable');
  const headers = {
    'Content-Type': f.mime, 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes',
  };
  if (range && obj.range) {
    // R2 renvoie { offset, length } ou { suffix } (les clés absentes peuvent valoir undefined)
    const r = obj.range;
    const suffix = Number.isFinite(r.suffix) ? Math.min(r.suffix, obj.size) : null;
    const offset = suffix !== null ? obj.size - suffix : (Number.isFinite(r.offset) ? r.offset : 0);
    const length = suffix !== null ? suffix : (Number.isFinite(r.length) ? r.length : obj.size - offset);
    return new Response(obj.body, { status: 206, headers: { ...headers, 'Content-Length': String(length), 'Content-Range': `bytes ${offset}-${offset + length - 1}/${obj.size}` } });
  }
  return new Response(obj.body, { headers: { ...headers, 'Content-Length': String(obj.size) } });
}

// Ménage de la nuit : les vidéos que plus aucune station ne cite (fichier retiré, station supprimée),
// envoyées depuis plus d'un jour (pour ne pas toucher un envoi en cours)
export async function sweepMedia(env) {
  if (!env.MEDIA) return { off: true };
  const used = new Set((await env.DB.prepare('SELECT DISTINCT r2_key FROM station_files WHERE r2_key IS NOT NULL').all()).results.map((r) => r.r2_key));
  const old = Date.now() - 864e5;
  const gone = []; let cursor;
  do {
    const page = await env.MEDIA.list({ prefix: 'stations/', limit: 1000, cursor });
    for (const o of page.objects) if (!used.has(o.key) && new Date(o.uploaded).getTime() < old) gone.push(o.key);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor && gone.length < 1000);
  for (let i = 0; i < gone.length; i += 500) await env.MEDIA.delete(gone.slice(i, i + 500));
  return { deleted: gone.length };
}

// Pour la page État du système
export async function mediaStatus(env) {
  if (!env.MEDIA) return { configured: false };
  // une vidéo reprise dans plusieurs stations n'est comptée qu'une fois
  const used = await env.DB.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS bytes FROM (SELECT r2_key, MAX(size) AS size FROM station_files WHERE r2_key IS NOT NULL GROUP BY r2_key)').first().catch(() => null);
  return { configured: true, videos: used?.n ?? null, bytes: used?.bytes ?? null };
}
