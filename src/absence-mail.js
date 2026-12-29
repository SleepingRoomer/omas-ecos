// E-mail aux absents dont l'accès est suspendu, avec le lien du formulaire. Envoyé par un organisateur, jamais tout seul.
import { cadre, codeLine, esc, spaceLink } from './fiches-mail.js';
import { longDate } from './mail.js';

const SUJET = 'Ton absence à la journée procédure';

export function absenceMail({ p, jp, url, day }) {
  const par = (t) => `<tr><td style="padding:0 30px 14px;font-size:16px;line-height:1.55">${t}</td></tr>`;
  const html = cadre({
    title: 'Nous ne t\'avons pas vu(e)', preheader: 'Raconte-nous ce qui s\'est passé.',
    body: `<tr><td style="padding:26px 30px 14px;font-size:16px;line-height:1.55">Bonjour ${esc(p.first_name)},<br><br>Tu avais une place à « ${esc(jp.name)} »${day ? `, le ${esc(longDate(day))}` : ''}. Nous ne t'avons pas vu(e), et nous espérons que tout va bien pour toi.</td></tr>
${par('Un imprévu, ça arrive à tout le monde. Mais nos événements sont faits par des internes bénévoles, et c\'est une grosse organisation : quand quelqu\'un ne vient pas, nous avons vraiment besoin d\'être prévenus en amont.')}
${par('<b>Pour l\'instant, ton espace INES et ta participation à nos prochains événements sont suspendus.</b> Raconte-nous ce qui s\'est passé. Les organisateurs liront ta réponse avec attention, puis décideront de la réouverture de ton accès.')}
<tr><td style="padding:6px 30px 18px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="#00807b" style="border-radius:10px"><a href="${spaceLink(url, p.code)}" style="display:inline-block;padding:15px 26px;font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none">Expliquer mon absence</a></td></tr></table></td></tr>
${codeLine(url, p.code)}`,
    foot: 'Une question ? Réponds à cet e-mail.',
  });
  return { kind: 'absence_jp', ref: `jpp${p.id}`, to: p.email, name: `${p.first_name} ${p.last_name}`, subject: SUJET, html };
}

// À qui écrire : les absents bloqués qui n'ont pas encore répondu. Une seule fois chacun.
export function absenceTargets(people, sent) {
  return people.filter((p) => p.email && p.state === 'bloque' && !p.justification && !sent.has(`jpp${p.id}`));
}
