// E-mail « les fiches sont disponibles », après une journée procédure. Mise en page en tableaux et couleurs pleines :
// lisible dans tous les clients mail, sans image distante. Envoyé par un organisateur (src/apres-jp.js), jamais tout seul.
import { STATIONS, MANNEQUINS } from './stations-fiches-data.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const BLOCS = [
  ['#2d2f84', '9 fiches', 'Les 8 procédures au programme et les réflexes communs, avec les points à dire devant l\'examinateur.'],
  ['#00807b', `${STATIONS.length} stations`, 'Un énoncé et sa grille de correction, pour s\'entraîner à deux.'],
  ['#2d2f84', 'Diaporama d\'otoscopie', 'Le tympan normal, puis 4 cas à reconnaître avec leur réponse.'],
  ['#00807b', `${MANNEQUINS.length} mannequins`, 'Le lien vers la page du fabricant, avec les anomalies possibles.'],
];

export const spaceLink = (url, code) => esc(`${url}/#/?role=etudiant&code=${encodeURIComponent(code)}`);
export const codeLine = (url, code) => `<tr><td style="padding:8px 30px 4px;font-size:14px;line-height:1.55">Le bouton ne marche pas ? Va sur <b>${esc(url.replace(/^https?:\/\//, ''))}</b> et entre ton code : <b style="letter-spacing:2px">${esc(code)}</b>. Il est personnel, ne le transfère pas.</td></tr>`;

// Cadre commun aux e-mails d'après journée : bandeau, titre, corps, pied. title, preheader, body et foot sont du HTML sûr.
export function cadre({ title, preheader, body, foot }) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
<body style="margin:0;background:#eeeff6;font-family:Arial,Helvetica,sans-serif;color:#191a3f">
<div style="display:none;max-height:0;overflow:hidden">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#eeeff6"><tr><td align="center" style="padding:24px 10px">
<table role="presentation" width="580" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:580px;width:100%;border-radius:16px;overflow:hidden">
<tr><td bgcolor="#2d2f84" style="padding:26px 30px 28px;border-bottom:5px solid #00a09a">
<div style="font-size:26px;font-weight:900;letter-spacing:-0.5px;color:#ffffff">INE<span style="color:#5fd6cf">S</span><span style="font-size:12px;font-weight:normal;letter-spacing:0;color:#d5d6ee">&nbsp; par <b>OMAS EXTERNAT</b></span></div>
<h1 style="margin:22px 0 0;font-size:26px;line-height:1.25;color:#ffffff">${title}</h1></td></tr>
${body}
<tr><td style="padding:20px 30px 26px;font-size:12px;line-height:1.5;color:#6e7090">Les organisateurs d'OMAS Externat, une association sans but lucratif.<br>${foot}</td></tr>
</table></td></tr></table></body></html>`;
}

// ouvert : ses fiches s'ouvrent déjà ; sinon, il lui reste son retour à envoyer
export function fichesMail({ p, jp, url, ouvert }) {
  const title = ouvert ? 'Tes fiches procédures sont disponibles' : 'Les fiches procédures t\'attendent';
  const intro = ouvert
    ? 'Les fiches procédures sont ouvertes sur INES, dans l\'onglet « Fiches ».'
    : 'Les fiches procédures sont prêtes sur INES. Pour les ouvrir, donne-nous d\'abord ton retour sur la journée : quelques minutes, enregistré sans ton nom. Sois le plus critique possible, c\'est ce qui nous aide à faire mieux.';
  const html = cadre({
    title, preheader: ouvert ? 'Fiches, stations et diaporama, dans ton espace INES.' : 'Quelques minutes de retour, et elles s\'ouvrent.',
    body: `<tr><td style="padding:26px 30px 6px;font-size:16px;line-height:1.55">Bonjour ${esc(p.first_name)},<br><br>${p.state === 'excuse' ? `Tu n'as pas pu venir, mais tu as quand même accès aux ressources (<b>${esc(jp.name)}</b>).` : `Merci d'avoir participé (<b>${esc(jp.name)}</b>).`} ${intro}</td></tr>
<tr><td style="padding:14px 30px 6px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="#00807b" style="border-radius:10px"><a href="${spaceLink(url, p.code)}" style="display:inline-block;padding:15px 26px;font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none">${ouvert ? 'Ouvrir mes fiches' : 'Donner mon retour'}</a></td></tr></table></td></tr>
<tr><td style="padding:22px 30px 4px;font-size:17px;font-weight:bold">Ce que tu vas y trouver</td></tr>
<tr><td style="padding:4px 30px 8px">${BLOCS.map(([color, t, d]) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0"><tr><td width="5" bgcolor="${color}" style="font-size:0">&nbsp;</td><td bgcolor="#f5f6fa" style="padding:12px 16px;font-size:14px;line-height:1.5;color:#4a4c68"><b style="font-size:16px;color:${color}">${t}</b><br>${d}</td></tr></table>`).join('')}</td></tr>
${codeLine(url, p.code)}`,
    foot: 'Une question, ou une erreur dans une fiche ? Réponds à cet e-mail.',
  });
  return { kind: 'fiches_jp', ref: `jpp${p.id}${ouvert ? '' : '|retour'}`, to: p.email, name: `${p.first_name} ${p.last_name}`, subject: title, html };
}

// À qui écrire : ceux dont les fiches sont ouvertes, et les présents qui doivent encore leur retour. Une seule fois chacun.
export function fichesTargets(people, sent) {
  return people.filter((p) => p.email && (p.fiches || p.state === 'retour') && !sent.has(`jpp${p.id}`) && !sent.has(`jpp${p.id}|retour`));
}
