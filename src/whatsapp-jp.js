// Groupes WhatsApp d'une journée procédure : un lien d'invitation pour les bénévoles, un pour les intervenants.
// Gardés dans settings, donc sans migration. Ils ne sortent que dans l'e-mail des personnes placées,
// jamais dans les formulaires publics ni dans les confirmations d'inscription.
export const whatsappKey = (who, id) => `jp_${who}_whatsapp:${Number(id)}`; // who : 'benevoles' ou 'intervenants'
export async function loadWhatsapp(db, who, id) {
  const r = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(whatsappKey(who, id)).first();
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
export async function saveWhatsapp(db, who, id, value, httpError) {
  const url = cleanWhatsapp(value);
  if (url === null) throw httpError(400, 'Ce n\'est pas un lien de groupe WhatsApp : il doit commencer par https://chat.whatsapp.com/');
  if (url) await db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(whatsappKey(who, id), url).run();
  else await db.prepare('DELETE FROM settings WHERE key = ?').bind(whatsappKey(who, id)).run();
  return url;
}
