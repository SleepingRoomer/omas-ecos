// Après une journée procédure : règles communes au serveur et au navigateur (testées)

// ---------- où en est un inscrit ----------
// bloque : absent, accès suspendu / excuse : absence acceptée / avant : sa demi-journée n'est pas finie
// retour : présent, retour à envoyer / rendu : retour envoyé / a_verifier : non émargé, rien n'est encore décidé
export function apresState(p, ended) {
  if (!p.checked_in_at) return p.absence === 'bloque' || p.absence === 'excuse' ? p.absence : ended ? 'a_verifier' : 'avant';
  if (p.retour) return 'rendu';
  return ended ? 'retour' : 'avant';
}
// Une présence enregistrée après coup lève le blocage d'elle-même
export const isBlocked = (p) => !!p && p.absence === 'bloque' && !p.checked_in_at;
// Le retour ouvre les fiches tout de suite ; un absent excusé les a avec les points clés
export const fichesFrom = (state, keypoints) => state === 'rendu' || (state === 'excuse' && !!keypoints);

// ---------- absence ----------
export const MOTIFS = ['Empêchement personnel ou familial', 'Garde, stage ou cours', 'Problème de transport', 'Oubli ou erreur de date', 'Autre'];
export const MIN_JUSTIF = 30;
export function cleanJustification(b) {
  const motif = MOTIFS.includes(b?.motif) ? b.motif : null;
  const texte = text(b?.texte);
  const prevenu = ['oui', 'non'].includes(b?.prevenu) ? b.prevenu : null;
  const errors = [];
  if (!motif) errors.push('Choisis un motif.');
  if (!prevenu) errors.push('Dis si tu avais prévenu quelqu\'un.');
  if (texte.length < MIN_JUSTIF) errors.push('Dis-nous en un peu plus, en une ou deux phrases.');
  return { errors, value: { motif, prevenu, texte } };
}

// ---------- retour ----------
const MAX_TEXT = 2000;
const text = (v) => String(v ?? '').trim().slice(0, MAX_TEXT);
const DUREE = [['court', 'Trop court'], ['bien', 'Bien'], ['long', 'Trop long']];

export const STATION_Q = {
  stars: [['intervenants', 'Les intervenants', 'Clarté, pédagogie, disponibilité'], ['materiel', 'Le matériel', 'État, quantité, réalisme'], ['pratique', 'La pratique', 'As-tu assez manipulé toi-même ?']],
  choice: [['duree', 'La durée', DUREE]],
  texts: [['critique', 'Ce qui n\'allait pas'], ['manque', 'Ce que tu aurais aimé']],
};
export const GENERAL_Q = {
  stars: [['global', 'La journée dans l\'ensemble', ''], ['accueil', 'L\'accueil et les informations reçues avant', ''], ['organisation', 'L\'organisation sur place', 'Horaires, attente, changements de salle']],
  choice: [['duree', 'La durée de la demi-journée', DUREE], ['groupe', 'La taille des groupes', [['petit', 'Trop petits'], ['bien', 'Bien'], ['grand', 'Trop grands']]]],
  texts: [['priorite', 'Si on ne devait changer qu\'une chose, ce serait quoi ?', true], ['manque', 'Qu\'est-ce que tu aurais aimé avoir et que tu n\'as pas eu ?'], ['prochaine', 'Qu\'est-ce que tu aimerais pour une prochaine session ?']],
};
export const PROJET_Q = {
  interet: ['Est-ce que ça t\'intéresse ?', [['oui', 'Oui'], ['peut-etre', 'Peut-être'], ['non', 'Non']]],
  ecrire: ['Serais-tu prêt(e) à créer des stations ?', [['oui', 'Oui'], ['modele', 'Oui, avec un modèle'], ['non', 'Non']]],
  groupe: ['As-tu déjà un groupe de 3 ?', [['oui', 'Oui'], ['cherche', 'Non, j\'en cherche un']]],
  rythme: ['Une fois par mois, c\'est…', [['peu', 'Pas assez'], ['bien', 'Bien'], ['trop', 'Trop']]],
};
export const MOMENTS = [['semaine', 'En semaine, l\'après-midi'], ['samedi', 'Le samedi'], ['dimanche', 'Le dimanche']];
export const PROJET_TEXTE = 'Tes idées, tes conditions, ou ce qui te freinerait';

const star = (v) => (Number.isInteger(v) && v >= 1 && v <= 5 ? v : null);
const pick = (v, opts) => (opts.some(([k]) => k === v) ? v : null);

// Ne garde que les réponses attendues, et liste ce qui manque. `ateliers` : [{ id, title }]
export function cleanRetour(b, ateliers) {
  const missing = [];
  const block = (src, Q, name) => {
    const out = {};
    for (const [k, l] of Q.stars) { out[k] = star(src?.[k]); if (!out[k]) missing.push(`${name} : ${l.toLowerCase()}`); }
    for (const [k, l, opts] of Q.choice) { out[k] = pick(src?.[k], opts); if (!out[k]) missing.push(`${name} : ${l.toLowerCase()}`); }
    for (const [k, , required] of Q.texts) { out[k] = text(src?.[k]); if (required && out[k].length < 5) missing.push(`${name} : la chose à changer en premier`); }
    return out;
  };
  const stations = {};
  for (const a of ateliers) {
    const s = b?.stations?.[a.id];
    stations[a.id] = s?.pas_fait ? { pas_fait: true } : block(s, STATION_Q, a.title || 'Atelier');
  }
  const general = block(b?.general, GENERAL_Q, 'En général');
  const p = b?.projet || {};
  const projet = { interet: pick(p.interet, PROJET_Q.interet[1]), texte: text(p.texte) };
  if (!projet.interet) missing.push('Le projet : est-ce que ça t\'intéresse');
  if (projet.interet && projet.interet !== 'non') {
    for (const k of ['ecrire', 'groupe', 'rythme']) { projet[k] = pick(p[k], PROJET_Q[k][1]); if (!projet[k]) missing.push(`Le projet : ${PROJET_Q[k][0].replace(/ \?$|…$/g, '').toLowerCase()}`); }
    projet.moments = MOMENTS.map(([k]) => k).filter((k) => Array.isArray(p.moments) && p.moments.includes(k));
  }
  return { missing, answers: { general, stations, projet }, contact: !!p.contact && !!projet.interet && projet.interet !== 'non' };
}

// ---------- synthèse ----------
export const mean = (list) => { const l = list.filter((x) => typeof x === 'number'); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : null; };
export function tally(list, opts) { return opts.map(([k, label]) => ({ key: k, label, n: list.filter((x) => (Array.isArray(x) ? x.includes(k) : x === k)).length })); }
export function stationAnswers(retours, id) { return retours.map((r) => ({ slot_id: r.slot_id, ...(r.answers.stations?.[id] || { pas_fait: true }) })).filter((s) => !s.pas_fait); }
