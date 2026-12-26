// Journées procédure : logique partagée entre le serveur et le navigateur
import { seriesStartsAt } from './planning-shared.js';

export const JP_STATUSES = { redaction: 'Rédaction', relecture: 'Relecture', validee: 'Validée' };

// Pictogrammes proposés pour illustrer un atelier
export const ATELIER_EMOJIS = ['🪡', '🧤', '💉', '👂', '👁️', '🎀', '♂️', '🫀', '⚡', '🫁', '🧠', '🦴', '🩸', '🩺', '🩻', '🧪', '💊', '🌡️', '🩹', '🧷', '👶', '🤰', '🦷', '🚑'];
// Numéros à suivre : les ateliers actifs de P1 à Pn dans l'ordre de la rotation, puis les inactifs.
// Rend { <ancien code>: <nouveau code> } pour ceux qui changent, vide si tout est déjà en ordre.
export function renumberAteliers(ateliers) {
  const no = (a) => Number(String(a.code).replace(/\D/g, '')) || 0;
  const order = [...ateliers].sort((a, b) => (b.active ? 1 : 0) - (a.active ? 1 : 0) || a.position - b.position || no(a) - no(b));
  return Object.fromEntries(order.map((a, i) => [a.code, `P${i + 1}`]).filter(([from, to]) => from !== to));
}
// Placement des intervenants (jp_slots.animators) avec les nouveaux codes
export function renameAnimators(animators, map) {
  const ren = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [Object.hasOwn(map, k) ? map[k] : k, v]));
  const { _ids, ...names } = animators || {};
  return { ...ren(names), ...(_ids ? { _ids: ren(_ids) } : {}) };
}
// Déplace un atelier actif à la place voulue (1 = le premier) : rend tous les id dans le nouvel ordre, les inactifs à la fin
export function moveAtelier(ateliers, id, place) {
  const on = ateliers.filter((a) => a.active).map((a) => a.id).filter((x) => x !== id);
  on.splice(Math.max(0, place - 1), 0, id);
  return [...on, ...ateliers.filter((a) => !a.active).map((a) => a.id)];
}
// Étages proposés ; le champ reste libre (« 1er étage, salle 12 »)
export const ETAGES = ['Sous-sol (-1)', 'Rez-de-chaussée', '1er étage', '2e étage', '3e étage'];
export const cleanEtage = (v) => String(v || '').trim().slice(0, 60);
export const atelierNo = (code) => String(code || '').replace(/\D/g, '') || String(code || '');

export function emptyAtelier() {
  return {
    emoji: '',
    etage: '',           // où il se tient ; se règle dans l'onglet Ateliers, pas dans la fiche
    objectif: '',
    ecos: '',
    deroule: { brief: '', demo: '', pratique: '', debrief: '' },
    postes: 2,
    materiel: [],        // par poste : { article, qte }
    consommables: [],    // par étudiant : { article, qte }
    grille: [],          // gestes observables (chaînes)
    erreurs: [],         // erreurs fréquentes (chaînes)
    points_cles: '',
    references: '',
  };
}

export function normalizeAtelier(c) {
  const base = emptyAtelier();
  const out = { ...base, ...(c || {}) };
  out.deroule = { ...base.deroule, ...((c || {}).deroule || {}) };
  for (const k of ['materiel', 'consommables', 'grille', 'erreurs']) if (!Array.isArray(out[k])) out[k] = [];
  out.postes = Number(out.postes) > 0 ? Number(out.postes) : 1;
  return out;
}

const filled = (s) => typeof s === 'string' && s.trim().length > 0;

export function atelierChecks(a, c) {
  const x = normalizeAtelier(c);
  const out = [];
  const err = (m) => out.push({ level: 'error', msg: m });
  const warn = (m) => out.push({ level: 'warn', msg: m });
  if (!filled(a.title)) err('Donner un titre à l\'atelier.');
  if (!filled(x.objectif)) err('Écrire l\'objectif de l\'atelier.');
  const g = x.grille.filter(filled).length;
  if (g < 4 || g > 8) err(`Mini-grille : ${g} geste(s), il en faut 4 à 8 pour tenir en 11 minutes de pratique.`);
  if (x.materiel.length === 0) err('Lister le matériel d\'un poste.');
  if (!filled(x.points_cles)) err('Rédiger les points clés envoyés aux étudiants.');
  if (!filled(x.ecos)) warn('Dire comment ce geste tombe en station d\'ECOS.');
  if (x.erreurs.filter(filled).length < 2) warn('Noter au moins deux erreurs fréquentes pour le débrief.');
  if (!filled(x.references)) warn('Ajouter les références.');
  return out;
}

// Heure tapée à la main : « 14 », « 14h », « 14 h 30 », « 14:00 »… rendue en HH:MM, ou null si elle est illisible
export function parseTime(v) {
  const m = /^(\d{1,2})\s*(?:[:hH.]\s*(\d{2})?)?$/.exec(String(v ?? '').trim());
  if (!m || Number(m[1]) > 23 || Number(m[2] || 0) > 59) return null;
  return `${m[1].padStart(2, '0')}:${m[2] || '00'}`;
}
// Créneaux lus en base : heures remises en HH:MM (d'anciennes saisies comme « 14h » ont pu passer), puis ordre chronologique
export const tidySlots = (slots) => slots.map((s) => ({ ...s, start_time: parseTime(s.start_time) || s.start_time }))
  .sort((a, b) => `${a.day} ${a.start_time}`.localeCompare(`${b.day} ${b.start_time}`));

// Pauses d'une journée (prière ou autre) : [{ label, time: 'HH:MM', minutes }], dans l'ordre de la journée
export const cleanBreaks = (list) => (Array.isArray(list) ? list : [])
  .map((b) => ({ label: String(b?.label || '').trim().slice(0, 40) || 'Pause prière', time: parseTime(b?.time), minutes: Math.min(60, Math.max(5, Math.round(Number(b?.minutes)) || 15)) }))
  .filter((b) => b.time).sort((a, b) => a.time.localeCompare(b.time)).slice(0, 6);

// Les inscrits sont convoqués une demi-heure avant le début des ateliers : c'est la seule heure qu'on leur annonce
export const CONVOCATION_MIN = 30;

// Rotation : le groupe g (1..n) commence à l'atelier g, puis avance d'un atelier à chaque tour.
// Une pause ne coupe jamais un atelier et ne commence jamais avant son heure : elle tombe à la fin du tour en cours,
// pour tous les groupes à la fois, et décale la suite. Hors du créneau, elle est ignorée.
export function rotation(nAteliers, startTime, minutes, transition, breaks = []) {
  const toMin = (t) => { const [h, m] = (parseTime(t) || '').split(':').map(Number); return h * 60 + m; };
  const fmtT = (t) => (Number.isFinite(t) ? `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}` : '--:--');
  const t0 = toMin(startTime || '09:00');
  const waiting = cleanBreaks(breaks).map((b) => ({ ...b, t: toMin(b.time) })).filter((b) => b.t > t0);
  const turns = []; const pauses = [];
  let end = t0;
  for (let r = 0; r < nAteliers; r++) {
    let start = r ? end + transition : t0;
    while (r && waiting.length && waiting[0].t <= start) {
      const b = waiting.shift();
      const from = Math.max(end, b.t);
      end = from + b.minutes;
      start = Math.max(start, end);
      pauses.push({ label: b.label, after: r, start: fmtT(from), end: fmtT(end) });
    }
    end = start + minutes;
    turns.push({ turn: r + 1, start: fmtT(start), end: fmtT(end) });
  }
  const atelierOf = (group, turn) => ((group - 1 + turn - 1) % nAteliers); // index 0..n-1
  return { turns, pauses, atelierOf, end: fmtT(end), convocation: fmtT(Math.max(0, t0 - CONVOCATION_MIN)) };
}

// Où en est un créneau à une heure donnée ('HH:MM') : { phase: 'avant' | 'tour' | 'pause' | 'change' | 'fini', turn, pause }.
// Hors d'un tour, « turn » est le prochain.
export function rotationNow({ turns, pauses = [] }, time) {
  const turn = turns.find((t) => time < t.end);
  if (!turn) return { phase: 'fini' };
  if (time >= turn.start) return { phase: 'tour', turn };
  const pause = pauses.find((b) => time >= b.start && time < b.end);
  if (pause) return { phase: 'pause', turn, pause };
  return { phase: turn === turns[0] ? 'avant' : 'change', turn };
}

// Brouillons des ateliers de la JP1 : à relire et valider par les animateurs
export const JP1_DRAFTS = [
  {
    code: 'P1', emoji: '🪡', title: 'Suture cutanée', discipline: 'Médecine d\'urgence',
    content: {
      objectif: 'Réaliser une suture cutanée par points simples sur un carré de suture, en verbalisant chaque étape comme dans une station sans PS.',
      ecos: 'Station « procédure » sur matériel de simulation : la suture figure dans la liste du matériel des ECOS-N 2025.',
      deroule: { brief: 'Objectif, matériel du poste, règles d\'asepsie.', demo: 'Un point simple complet, commenté à voix haute.', pratique: 'Chaque étudiant réalise au moins deux points en verbalisant.', debrief: 'Les erreurs les plus fréquentes et les points clés.' },
      postes: 3,
      materiel: [{ article: 'Carré de suture (peau synthétique)', qte: 1 }, { article: 'Porte-aiguille', qte: 1 }, { article: 'Pince à disséquer à griffes', qte: 1 }, { article: 'Ciseaux', qte: 1 }, { article: 'Collecteur à aiguilles', qte: 1 }],
      consommables: [{ article: 'Fil monofilament 3/0 serti', qte: 1 }, { article: 'Paire de gants stériles', qte: 1 }, { article: 'Compresses stériles', qte: 2 }],
      grille: ['Explique le geste et verbalise l\'anesthésie locale après avoir vérifié les allergies', 'Enfile les gants stériles sans faute d\'asepsie', 'Verbalise le nettoyage de la plaie et la recherche d\'un corps étranger', 'Monte l\'aiguille au tiers postérieur dans le porte-aiguille', 'Pique perpendiculairement à la peau, à égale distance des deux berges', 'Réalise un nœud à la pince sans chevauchement des berges', 'Coupe les fils à bonne longueur et jette l\'aiguille dans le collecteur', 'Explique les soins locaux et la date d\'ablation des fils'],
      erreurs: ['Contamination des gants en les enfilant', 'Aiguille tenue trop près de la pointe', 'Traction excessive qui fait chevaucher les berges'],
      points_cles: 'Asepsie tout au long du geste. Aiguille montée au tiers postérieur, entrée perpendiculaire à la peau, sortie symétrique. Nœud serré sans ischémier les berges. Toujours annoncer les soins et le délai d\'ablation des fils, qui dépend de la localisation.',
      references: 'À compléter par l\'animateur.',
    },
  },
  {
    code: 'P2', emoji: '🎀', title: 'Palpation mammaire', discipline: 'Gynécologie-obstétrique',
    content: {
      objectif: 'Conduire un examen des seins complet et méthodique sur buste de simulation, et décrire une anomalie.',
      ecos: 'Station « examen clinique » sur matériel de simulation : la palpation mammaire figure dans la liste des ECOS-N 2025.',
      deroule: { brief: 'Objectif, principe du buste, consentement et présence d\'un tiers.', demo: 'Examen complet commenté.', pratique: 'Chaque étudiant examine le buste et décrit ce qu\'il trouve.', debrief: 'Méthode, description d\'une masse, conduite à tenir.' },
      postes: 2,
      materiel: [{ article: 'Buste de palpation mammaire', qte: 1 }],
      consommables: [],
      grille: ['Explique l\'examen, recueille le consentement et propose la présence d\'un tiers', 'Inspecte les seins bras le long du corps puis bras levés', 'Palpe les deux seins à plat, quadrant par quadrant, sillon sous-mammaire compris', 'Recherche un écoulement mamelonnaire', 'Palpe les aires axillaires et sus-claviculaires des deux côtés', 'Décrit une masse : siège, taille, consistance, mobilité, limites', 'Annonce la suite : imagerie adaptée à l\'âge'],
      erreurs: ['Examen d\'un seul sein', 'Oubli des aires ganglionnaires', 'Description incomplète de la masse (siège en rayon horaire oublié)'],
      points_cles: 'Toujours bilatéral et comparatif. Inspection avant palpation. Une masse se décrit par son siège (quadrant ou rayon horaire et distance au mamelon), sa taille, sa consistance, sa mobilité et ses limites. On termine par les aires ganglionnaires et la suite à donner.',
      references: 'À compléter par l\'animateur.',
    },
  },
  {
    code: 'P3', emoji: '🧤', title: 'Toucher rectal', discipline: 'Urologie',
    content: {
      objectif: 'Réaliser un toucher rectal sur mannequin en respectant la pudeur et l\'information du patient, et décrire la prostate.',
      ecos: 'Station « examen clinique » sur matériel de simulation : le toucher rectal masculin figure dans la liste des ECOS-N 2025.',
      deroule: { brief: 'Objectif, information, consentement, présence d\'un tiers.', demo: 'Examen commenté sur le mannequin.', pratique: 'Chaque étudiant réalise l\'examen et décrit la prostate.', debrief: 'Description normale et pathologique.' },
      postes: 2,
      materiel: [{ article: 'Mannequin de toucher rectal', qte: 1 }],
      consommables: [{ article: 'Paire de gants non stériles', qte: 1 }, { article: 'Dose de lubrifiant', qte: 1 }],
      grille: ['Explique l\'examen, recueille le consentement et propose un tiers', 'Installe le patient et verbalise la position', 'Inspecte la marge anale', 'Introduit l\'index ganté et lubrifié en douceur', 'Évalue le tonus du sphincter', 'Décrit la prostate : taille, consistance, sillon médian, nodule, douleur', 'Inspecte le doigtier et conclut'],
      erreurs: ['Information et consentement oubliés', 'Pas d\'inspection de la marge anale', 'Description de la prostate incomplète'],
      points_cles: 'Information, consentement et pudeur avant tout. Inspection de la marge anale, puis palpation douce. La prostate se décrit par sa taille, sa consistance, son sillon médian, la présence d\'un nodule et la douleur. On regarde toujours le doigtier.',
      references: 'À compléter par l\'animateur.',
    },
  },
  {
    code: 'P4', emoji: '👂', title: 'Otoscopie', discipline: 'ORL',
    content: {
      objectif: 'Manipuler l\'otoscope correctement, reconnaître un tympan normal et les principales anomalies.',
      ecos: 'Station « examen clinique » ou « iconographie » : l\'examen de l\'oreille figure dans la liste des ECOS-N 2025.',
      deroule: { brief: 'Objectif et matériel.', demo: 'Otoscopie commentée, puis lecture de photos.', pratique: 'Manipulation sur modèle, puis lecture de photos de tympans.', debrief: 'Repères du tympan normal, otite moyenne aiguë, otite séromuqueuse, perforation.' },
      postes: 2,
      materiel: [{ article: 'Otoscope', qte: 1 }, { article: 'Modèle d\'oreille ou photos de tympans', qte: 1 }],
      consommables: [{ article: 'Spéculum à usage unique', qte: 1 }],
      grille: ['Choisit un spéculum adapté au conduit', 'Tire le pavillon en haut et en arrière chez l\'adulte', 'Tient l\'otoscope avec la main en appui sur la joue', 'Examine le conduit puis le tympan', 'Nomme les repères : manche du marteau, triangle lumineux', 'Décrit l\'anomalie d\'une photo et propose le diagnostic', 'Examine l\'autre oreille'],
      erreurs: ['Otoscope tenu sans appui', 'Traction du pavillon dans le mauvais sens', 'Description sans repères anatomiques'],
      points_cles: 'Appui de la main sur la joue pour ne pas blesser le conduit. Pavillon tiré en haut et en arrière chez l\'adulte. On décrit le conduit puis le tympan, avec ses repères, avant de conclure. Toujours les deux oreilles.',
      references: 'À compléter par l\'animateur.',
    },
  },
  {
    code: 'P5', emoji: '💉', title: 'Gants stériles et injection IM', discipline: 'Médecine générale',
    content: {
      objectif: 'Enfiler des gants stériles sans faute et réaliser une injection intramusculaire sur pad, en sécurité.',
      ecos: 'Station « procédure » : gants stériles et matériel d\'injection IM figurent dans la liste des ECOS-N 2025.',
      deroule: { brief: 'Objectif, règles de sécurité, produits étiquetés « simulation ».', demo: 'Enfilage des gants puis injection commentée.', pratique: 'Chaque étudiant enfile les gants puis réalise une injection.', debrief: 'Vérifications avant l\'injection, sécurité des aiguilles.' },
      postes: 3,
      materiel: [{ article: 'Pad d\'injection IM', qte: 1 }, { article: 'Collecteur à aiguilles', qte: 1 }],
      consommables: [{ article: 'Paire de gants stériles', qte: 1 }, { article: 'Seringue 5 mL', qte: 1 }, { article: 'Aiguille de prélèvement', qte: 1 }, { article: 'Aiguille IM', qte: 1 }, { article: 'Ampoule de sérum physiologique étiquetée « simulation »', qte: 1 }, { article: 'Compresses', qte: 2 }],
      grille: ['Vérifie la prescription : patient, produit, dose, voie, horaire', 'Recherche une contre-indication : anticoagulant, trouble de l\'hémostase', 'Réalise une friction hydroalcoolique et enfile les gants sans contaminer leur face externe', 'Prépare la seringue et change d\'aiguille', 'Repère le site d\'injection et désinfecte', 'Pique perpendiculairement, injecte lentement, retire et comprime', 'Jette l\'aiguille dans le collecteur sans la recapuchonner', 'Trace l\'injection'],
      erreurs: ['Face externe des gants touchée', 'Contre-indications non recherchées', 'Aiguille recapuchonnée'],
      points_cles: 'On vérifie la prescription et les contre-indications avant de préparer quoi que ce soit. Gants stériles : on ne touche que la face interne du premier gant. Aiguille jetée immédiatement dans le collecteur, jamais recapuchonnée. On trace l\'injection.',
      references: 'À compléter par l\'animateur.',
    },
  },
  {
    code: 'P6', emoji: '♂️', title: 'Palpation testiculaire', discipline: 'Urologie',
    content: {
      objectif: 'Examiner les bourses de façon méthodique sur mannequin et décrire une anomalie.',
      ecos: 'Station « examen clinique » : examen des organes génitaux externes sur matériel de simulation.',
      deroule: { brief: 'Objectif, information, consentement, tiers.', demo: 'Examen commenté.', pratique: 'Chaque étudiant examine et décrit.', debrief: 'Masse testiculaire, varicocèle, hydrocèle, hernie.' },
      postes: 2,
      materiel: [{ article: 'Mannequin d\'examen testiculaire', qte: 1 }],
      consommables: [{ article: 'Paire de gants non stériles', qte: 1 }],
      grille: ['Explique l\'examen, recueille le consentement et propose un tiers', 'Inspecte les bourses debout et couché', 'Palpe chaque testicule entre le pouce et deux doigts, en comparant', 'Palpe l\'épididyme et le cordon spermatique', 'Recherche une varicocèle ou une hernie à la manœuvre de Valsalva', 'Décrit une anomalie et verbalise la transillumination', 'Explique l\'autopalpation'],
      erreurs: ['Examen non comparatif', 'Épididyme et cordon oubliés', 'Examen uniquement couché'],
      points_cles: 'Examen comparatif, debout puis couché. On palpe le testicule, l\'épididyme puis le cordon. Une masse dure du testicule fait évoquer un cancer jusqu\'à preuve du contraire. On termine en expliquant l\'autopalpation.',
      references: 'À compléter par l\'animateur.',
    },
  },
  {
    code: 'P7', emoji: '🫀', title: 'Arrêt cardio-respiratoire', discipline: 'Médecine d\'urgence',
    content: {
      objectif: 'Reconnaître un arrêt cardiaque, alerter et réaliser une réanimation de base de qualité avec un défibrillateur.',
      ecos: 'Station « urgence » ou « procédure » : le mannequin de massage cardiaque figure dans la liste des ECOS-N 2025.',
      deroule: { brief: 'Objectif, mannequin et défibrillateur de formation.', demo: 'Séquence complète commentée.', pratique: 'Chaque étudiant enchaîne reconnaissance, alerte, compressions et défibrillateur, avec relais.', debrief: 'Qualité des compressions, minimiser les interruptions.' },
      postes: 2,
      materiel: [{ article: 'Mannequin de réanimation adulte', qte: 1 }, { article: 'Défibrillateur de formation', qte: 1 }],
      consommables: [{ article: 'Lingette désinfectante', qte: 1 }],
      grille: ['Vérifie la sécurité et évalue la conscience', 'Libère les voies aériennes et vérifie la respiration en 10 secondes au plus', 'Alerte le 15 ou le 112 et demande un défibrillateur', 'Place les mains au centre du thorax', 'Comprime de 5 à 6 cm, à 100 à 120 par minute, avec relâchement complet', 'Pose le défibrillateur dès qu\'il arrive et suit ses consignes', 'Reprend les compressions aussitôt après le choc'],
      erreurs: ['Vérification de la respiration trop longue', 'Compressions trop superficielles ou trop rapides', 'Interruptions trop longues autour du choc'],
      points_cles: 'Inconscient et ne respire pas normalement : c\'est un arrêt. On alerte, on comprime tout de suite et on fait chercher un défibrillateur. Compressions de 5 à 6 cm, 100 à 120 par minute, relâchement complet, interruptions minimales. On reprend les compressions dès le choc délivré.',
      references: 'À compléter par l\'animateur.',
    },
  },
];

// ---------- intervenants d'un atelier ----------
// Nombre voulu par atelier et par créneau, gardé dans le contenu de l'atelier (`intervenants`, 1 par défaut).
export const MAX_INTERVENANTS = 4;
export const atelierNeed = (a) => Math.min(MAX_INTERVENANTS, Math.max(1, Math.round(Number(a?.intervenants)) || 1));
// Plusieurs noms dans un même champ : « Dr Martin, Dr Petit » ou « Dr Martin et Dr Petit »
export const splitNames = (text) => String(text || '').split(/\s*[,;/&+]\s*|\s+et\s+/).map((x) => x.trim()).filter(Boolean);
// jp_slots.animators = { <code>: "Prénom Nom, Prénom Nom", _ids: { <code>: [ids] } } : les inscrits d'abord, puis les noms
// saisis à la main. Avant le choix du nombre, _ids gardait un seul identifiant et non une liste : les deux se lisent.
export function atelierTeam(animators, code) {
  const ids = [animators?._ids?.[code] ?? []].flat().map(Number).filter(Boolean);
  const names = splitNames(animators?.[code]);
  return { ids, names, free: names.slice(ids.length) };
}

// ---------- bénévoles d'une journée procédure ----------
// Postes définis par les organisateurs : nom libre, nombre voulu par demi-journée. Un poste sans identifiant en reçoit un.
export function cleanPosts(list) {
  const kept = [];
  for (const p of Array.isArray(list) ? list : []) {
    const name = String(p?.name || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!name || kept.length >= 12) continue;
    kept.push({ id: /^[a-z0-9]{2,12}$/.test(String(p?.id || '')) ? String(p.id) : '', name, count: Math.min(50, Math.max(0, Math.round(Number(p?.count)) || 0)) });
  }
  // les identifiants déjà donnés sont gardés (les placements s'y réfèrent) ; les nouveaux postes en reçoivent un libre
  const seen = new Set();
  for (const p of kept) { if (p.id && !seen.has(p.id)) seen.add(p.id); else p.id = ''; }
  let n = 1;
  for (const p of kept) { if (!p.id) { while (seen.has(`p${n}`)) n++; p.id = `p${n}`; seen.add(p.id); } }
  return kept;
}
// Où en est chaque poste sur chaque créneau : { seats, filled, bySlot: { <créneau>: { <poste>: { need, got } } } }.
// Un bénévole placé sur un poste retiré, ou sur un créneau qui n'existe plus, ne compte pas ; au-delà du nombre voulu non plus.
export function benevoleCover(posts, slots, rows) {
  const bySlot = {}; let seats = 0; let filled = 0;
  for (const s of slots || []) {
    bySlot[s.id] = {};
    for (const p of posts || []) {
      const got = (rows || []).filter((r) => r.assign?.[s.id] === p.id).length;
      bySlot[s.id][p.id] = { need: p.count, got };
      seats += p.count; filled += Math.min(got, p.count);
    }
  }
  return { seats, filled, bySlot };
}

// ---------- vœux de créneau des inscrits ----------
// 2 = idéal, 1 = possible, 0 = impossible, par identifiant de créneau. Sans vœux enregistrés, tout est possible.
// Réglages gardés dans settings (clé `jp_wishes:<id>`). Sans réglages, la journée n'utilise pas les vœux : tout se passe
// comme avant et chacun voit son créneau dès qu'il est placé.
export function cleanWishRules(r) {
  if (!r || typeof r !== 'object') return null;
  const int = (v, d, min) => { const n = Math.round(Number(v)); return v === '' || v == null || !Number.isFinite(n) ? d : Math.max(min, n); };
  const until = r.until && !Number.isNaN(new Date(r.until).getTime()) ? new Date(r.until).toISOString() : '';
  return { open: !!r.open, until, min: int(r.min, 2, 1), max_ideal: int(r.max_ideal, 2, 0), capacity: int(r.capacity, 0, 0), published: !!r.published,
    auto_invite: r.auto_invite == null ? null : !!r.auto_invite }; // null : jamais choisi, donc rien ne part tout seul
}
// À qui le code part tout seul : une adresse, pas encore d'envoi réussi (`sent`), et pas un doublon d'un autre inscrit
// (même nom et même adresse, par exemple après un second import) qui recevrait deux codes.
export function autoInvitees(people, sent, only = null) {
  const key = (p) => [p.email, p.last_name, p.first_name].map((x) => String(x || '').trim().toLowerCase()).join('|');
  const seen = new Set(); const out = [];
  for (const p of [...people].sort((a, b) => a.id - b.id)) {
    if (!String(p.email || '').trim()) continue;
    const twin = seen.has(key(p)); seen.add(key(p));
    if (!twin && !sent.has(p.id) && (!only || only.has(p.code))) out.push(p);
  }
  return out;
}
export const jpWishesOpen = (rules, now = Date.now()) => !!rules?.open && !rules.published && (!rules.until || now < new Date(rules.until).getTime());
// Le créneau reste caché à l'inscrit tant que l'attribution n'est pas publiée
export const jpSlotVisible = (rules) => !rules || rules.published;
// Échanges entre inscrits : fermés tant que les organisateurs ne les ouvrent pas, puis jusqu'à N heures avant la première convocation concernée
export function cleanSwapRules(r) {
  const n = Math.round(Number(r?.close_hours));
  return { open: !!r?.open, close_hours: r?.close_hours === '' || r?.close_hours == null || !Number.isFinite(n) ? 48 : Math.max(0, n) };
}
export function jpSwapWindow(rules, slots, now = Date.now()) {
  if (!rules?.open) return { ok: false, why: 'Les échanges ne sont pas ouverts.' };
  if (!slots.length || slots.some((s) => !s)) return { ok: false, why: 'Tu n\'as pas encore de créneau.' };
  const limit = Math.min(...slots.map((s) => seriesStartsAt(s.day, s.convocation).getTime())) - rules.close_hours * 3600e3;
  const until = new Date(limit).toISOString();
  return now < limit ? { ok: true, until } : { ok: false, why: 'Le délai pour échanger est passé.', until };
}
// Binômes : une date limite, et plus rien une fois les groupes formés
export function cleanDuoRules(r) {
  const t = r?.until ? new Date(r.until).getTime() : NaN;
  return { open: !!r?.open, until: Number.isNaN(t) ? '' : new Date(t).toISOString() };
}
export function jpDuoWindow(rules, visible, p, now = Date.now()) {
  const no = (why) => ({ ok: false, why });
  if (!rules?.open) return no('Les binômes ne sont pas ouverts.');
  if (!visible) return no('Les créneaux ne sont pas encore publiés.');
  if (!p?.slot_id) return no('Tu n\'as pas encore de créneau.');
  if (p.group_no) return no('Les groupes sont déjà formés.');
  if (rules.until && now >= new Date(rules.until).getTime()) return no('La date limite pour former un binôme est passée.');
  return { ok: true };
}
// ---------- suivi des échanges et des binômes ----------
// `rows` : demandes telles que les rend /jp/:id/demandes (kind 'swap' ou 'duo', state 'open', 'done', 'cancelled', 'broken', 'expired', 'gone')
export function requestCounts(rows) {
  const of = (kind) => {
    const l = rows.filter((r) => r.kind === kind); const n = (...st) => l.filter((r) => st.includes(r.state)).length;
    return { total: l.length, open: n('open'), done: n('done'), ended: n('cancelled', 'broken', 'expired', 'gone') };
  };
  return { swap: of('swap'), duo: of('duo') };
}
const publicSwaps = (rows) => rows.filter((r) => r.kind === 'swap' && r.state === 'open' && r.wanted?.length);
// Par créneau : combien d'inscrits cherchent à le quitter, combien cherchent à y venir
export function swapDemand(slots, rows) {
  const open = publicSwaps(rows);
  return slots.map((s) => ({ slot_id: s.id, leaving: open.filter((r) => r.slot_id === s.id).length, wanting: open.filter((r) => r.wanted.includes(s.id)).length }));
}
// Demandes ouvertes qui se correspondent : chacun cherche le créneau de l'autre, il ne manque qu'un accord
export function swapMatches(rows) {
  const open = publicSwaps(rows);
  return open.flatMap((a, i) => open.slice(i + 1).filter((b) => a.slot_id !== b.slot_id && a.wanted.includes(b.slot_id) && b.wanted.includes(a.slot_id)).map((b) => [a, b]));
}
// Groupes d'un créneau : les binômes d'abord, puis les autres dans l'ordre reçu, toujours dans le groupe le moins rempli.
// Rend une Map id -> numéro de groupe (1 à n). Sans binôme : à tour de rôle.
export function formGroups(ids, duos, n) {
  const here = new Set(ids); const size = Array(n).fill(0); const out = new Map();
  const put = (list) => { const g = size.indexOf(Math.min(...size)); size[g] += list.length; list.forEach((id) => out.set(id, g + 1)); };
  for (const d of duos) if (d.every((id) => here.has(id) && !out.has(id))) put(d);
  for (const id of ids) if (!out.has(id)) put([id]);
  return out;
}
// Places par créneau : le nombre fixé par les organisateurs, sinon des effectifs égaux
export const jpCapacity = (rules, nPeople, nSlots) => rules?.capacity || Math.ceil(nPeople / Math.max(1, nSlots));

// Un créneau sans nombre de places (journée sans vœux) n'est jamais complet
export const slotFull = (n, cap) => cap != null && n >= cap;
// Groupe où ajouter quelqu'un sur un créneau dont les groupes sont déjà formés : le moins rempli. null s'ils ne le sont pas encore.
export function freeGroup(taken, n) {
  if (!taken.length || !n) return null;
  const size = Array(n).fill(0); for (const g of taken) if (g >= 1 && g <= n) size[g - 1] += 1;
  return size.indexOf(Math.min(...size)) + 1;
}

// Changer un inscrit de groupe sans toucher aux autres : le message d'erreur, ou null si c'est possible. n : nombre de groupes du créneau.
export function groupError(p, group, n) {
  if (p.status === 'annule') return 'Cette inscription est annulée.';
  if (!p.slot_id) return 'Cet inscrit n\'a pas de créneau : choisis-lui un créneau d\'abord.';
  if (!p.group_no) return 'Les groupes de ce créneau ne sont pas encore formés.';
  if (!Number.isInteger(group) || group < 1 || group > n) return 'Ce groupe n\'existe pas.';
  return null;
}

export function checkJpWishes(slots, rules, wishes) {
  const w = Object.fromEntries(slots.map((s) => [s.id, [0, 1, 2].includes(wishes?.[s.id]) ? wishes[s.id] : 1]));
  const ideal = slots.filter((s) => w[s.id] === 2).length;
  const ok = slots.filter((s) => w[s.id] >= 1).length;
  const min = Math.min(rules.min, slots.length);
  const errors = [];
  if (ok < min) errors.push(`Laisse au moins ${min} créneau${min > 1 ? 'x' : ''} en idéal ou possible (tu en as ${ok}).`);
  if (rules.max_ideal && ideal > rules.max_ideal) errors.push(`Choisis au plus ${rules.max_ideal} créneau${rules.max_ideal > 1 ? 'x' : ''} en idéal (tu en as ${ideal}).`);
  return { wishes: w, ideal, ok, min, errors };
}

// ---------- vue d'ensemble d'une journée procédure ----------
// Les étapes de préparation, dans l'ordre où on les fait, avec où en est chacune.
// state : 'done' (terminé), 'todo' (il reste quelque chose à faire), 'wait' (rien à faire pour l'instant).
// `plan` est la réponse de /jp/:id/plan, `participants` celle de /jp/:id/participants, `intervenants` le nombre d'inscrits,
// `benevoles` la réponse de /jp/:id/benevoles ({ posts, rows }) : l'étape n'apparaît que si des postes sont définis.
const pl = (n, one, many) => `${n} ${n > 1 ? many : one}`;
export function jpSteps({ jp, plan, participants = [], intervenants = 0, benevoles = null }) {
  const ateliers = plan?.ateliers || [];
  const slots = plan?.slots || [];
  const n = ateliers.length;
  const valid = ateliers.filter((a) => a.status === 'validee').length;
  const review = ateliers.filter((a) => a.status === 'relecture').length;

  const seats = slots.length * ateliers.reduce((t, a) => t + atelierNeed(a), 0);
  const filled = slots.reduce((t, s) => t + ateliers.reduce((k, a) => { const e = atelierTeam(s.animators, a.code); return k + Math.min(atelierNeed(a), e.ids.length + e.free.length); }, 0), 0);

  const active = participants.filter((p) => p.status !== 'annule');
  const noSlot = active.filter((p) => !p.slot_id).length;
  const placed = active.length - noSlot;
  const noGroup = active.filter((p) => p.slot_id && !p.group_no).length;

  const bPosts = benevoles?.posts || []; const bRows = benevoles?.rows || [];
  const cover = benevoleCover(bPosts, slots, bRows);

  const steps = [
    { key: 'ateliers', tab: 'ateliers', title: 'Fiches des ateliers', action: 'Voir les ateliers',
      state: !n ? 'todo' : valid === n ? 'done' : 'todo',
      detail: !n ? 'Aucun atelier pour l\'instant.' : valid === n ? `Les ${n} fiches sont validées.`
        : `${valid} sur ${n} ${valid > 1 ? 'validées' : 'validée'}${review ? `, ${review} en relecture` : ''}.` },
    { key: 'intervenants', tab: 'intervenants', title: 'Intervenants', action: seats && filled < seats ? 'Placer les intervenants' : 'Voir les intervenants',
      state: !seats ? 'wait' : filled === seats ? 'done' : 'todo',
      detail: !seats ? 'Il faut d\'abord des ateliers et des créneaux.'
        : `${pl(intervenants, 'intervenant inscrit', 'intervenants inscrits')}. ${filled === seats ? 'Chaque atelier a ses animateurs sur tous les créneaux.' : `${pl(seats - filled, 'place d\'animateur à pourvoir', 'places d\'animateur à pourvoir')} sur ${seats}.`}` },
    ...(bPosts.length ? [{ key: 'benevoles', tab: 'benevoles', title: 'Bénévoles', action: cover.filled < cover.seats ? 'Placer les bénévoles' : 'Voir les bénévoles',
      state: !cover.seats ? 'wait' : cover.filled === cover.seats ? 'done' : 'todo',
      detail: !cover.seats ? 'Indique combien il en faut par poste.'
        : `${pl(bRows.length, 'bénévole inscrit', 'bénévoles inscrits')}. ${cover.filled === cover.seats ? 'Tous les postes sont pourvus sur tous les créneaux.' : `${pl(cover.seats - cover.filled, 'poste à pourvoir', 'postes à pourvoir')} sur ${cover.seats}.`}` }] : []),
    { key: 'inscrits', tab: 'inscrits', title: 'Inscrits', action: !active.length ? 'Importer les inscrits' : noSlot ? 'Placer les inscrits' : 'Voir les inscrits',
      state: !active.length ? 'todo' : noSlot ? 'todo' : 'done',
      detail: !active.length ? 'Aucun inscrit importé pour l\'instant.'
        : `${pl(active.length, 'inscrit', 'inscrits')}${noSlot ? `, dont ${noSlot} sans créneau` : ', tous placés dans un créneau'}.` },
    { key: 'groupes', tab: 'planning', title: 'Groupes et rotations', action: placed && noGroup ? 'Former les groupes' : 'Voir les groupes',
      state: !placed ? 'wait' : noGroup ? 'todo' : 'done',
      detail: !placed ? 'À faire une fois les inscrits placés dans leurs créneaux.'
        : noGroup ? `${pl(noGroup, 'inscrit n\'a pas encore de groupe', 'inscrits n\'ont pas encore de groupe')}.` : 'Tous les inscrits ont un groupe.' },
    { key: 'materiel', tab: 'materiel', title: 'Matériel', action: 'Voir la liste de courses',
      state: 'wait',
      detail: placed ? `Liste calculée pour ${pl(placed, 'inscrit', 'inscrits')}, à imprimer avant les achats.` : 'La liste se calcule à partir des fiches et du nombre d\'inscrits.' },
    { key: 'jour', tab: null, title: 'Jour J', action: null,
      state: jp?.show_planning && jp?.keypoints_published ? 'done' : placed && !noGroup ? 'todo' : 'wait',
      detail: 'Ouvre le parcours aux inscrits quand les groupes sont prêts, puis publie les points clés le soir de la journée.' },
  ];
  // la prochaine étape : la première qui reste à faire
  const next = steps.find((s) => s.state === 'todo')?.key || null;
  return { steps, next, counts: { ateliers: n, valid, seats, filled, inscrits: active.length, noSlot, noGroup, intervenants } };
}

// « dans 3 jours », « demain », « aujourd'hui », « terminée » : où l'on en est par rapport aux jours d'une session
export function whenLabel(days, today) {
  const ds = (days || []).filter(Boolean).slice().sort();
  if (!ds.length) return { key: 'none', label: 'Sans date' };
  if (today > ds[ds.length - 1]) return { key: 'past', label: 'Terminée' };
  if (today >= ds[0]) return { key: 'now', label: ds.includes(today) ? 'Aujourd\'hui' : 'En cours' };
  const d = Math.round((Date.parse(`${ds[0]}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 864e5);
  return { key: 'soon', label: d === 1 ? 'Demain' : `Dans ${d} jours` };
}
export const parisTime = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
export const parisToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
