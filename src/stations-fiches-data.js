// Stations d'entraînement des journées procédure (OMAS Externat), servies avec les fiches, aux membres connectés uniquement.
// Reprises des documents des intervenants, sans les consignes de mise en place du mannequin.
const PS = 'Il s\'agit d\'une station sans PS ni PSS.';
const SEIN = [
  'Se présente ET explique simplement le principe de l\'examen',
  'Recueille le consentement de la patiente',
  'Se désinfecte les mains au SHA',
  'Réalise l\'inspection des deux seins',
  'Recherche une anomalie cutanée : peau d\'orange, rétraction, écoulement visible ou spontané, érythème (au moins 2)',
  'Recherche une asymétrie ou une masse visible',
  'Palpe les deux seins de façon symétrique, les 2 mains à plat, quadrant par quadrant',
  'Caractérise la masse : localisation, taille, consistance, contours et mobilité',
  'Recherche une adhérence aux plans superficiel et profond',
  'Palpe la région de l\'aréole à la recherche d\'un écoulement provoqué',
  'Examine les aires ganglionnaires axillaires des deux côtés',
  'Examine les aires ganglionnaires sus-claviculaires des deux côtés',
];
const OTO = (consent, sens) => [
  'Se présente ET explique le déroulé de l\'examen à réaliser',
  consent,
  'Se désinfecte les mains au SHA',
  'Annonce la réalisation d\'une otoscopie bilatérale',
  'Choisit un spéculum adapté au conduit auditif du mannequin',
  'Vérifie le fonctionnement de l\'otoscope et la qualité de l\'éclairage',
  'Inspecte le pavillon de l\'oreille',
  sens,
  'Introduit progressivement le spéculum sous contrôle visuel, sans geste brusque ni appui excessif',
  'Explore le conduit auditif externe : recherche un œdème, une inflammation, un corps étranger ou un écoulement, et en précise l\'aspect',
  'Décrit les tympans et identifie les éléments visibles : couleur, transparence, relief, repères anatomiques, intégrité, recherche d\'une perforation',
];

// Documents PDF et images des stations rangés dans public/documents : servis par /api/fiches/..., jamais en direct (src/index.js).
export const DOCUMENTS = [
  { id: 'diaporama-otoscopie', fiche: 'otoscopie', title: 'Diaporama d\'otoscopie', sub: 'Tympan normal et 4 cas à reconnaître, PDF', file: 'diaporama-otoscopie.pdf' },
];
// Pages des fabricants : de simples liens, rien n'est copié chez nous
const LT = 'https://limbsandthings.com/global/products/';
export const MANNEQUINS = [
  { fiche: 'otoscopie', title: 'Otoscopie, mannequin officiel', sub: 'Adam,Rouilly, AR402 : les 48 aspects possibles, PDF en anglais', url: 'https://www.adam-rouilly.co.uk/wp-content/uploads/adamrouilly/documents/adam-rouilly-instruction-manuals/AR402.pdf' },
  { fiche: 'otoscopie', title: 'Otoscopie, autre mannequin', sub: 'Medprint, TYMPANO : les 8 tympans du coffret ECOS, PDF', url: 'https://www.m3d-print.com/wp-content/uploads/2024/02/tympano-coffret-ecos-medprint_FR_2024_BD.pdf' },
  { fiche: 'toucher-rectal', title: 'Toucher rectal', sub: 'Limbs & Things, page en anglais', url: `${LT}60171-male-rectal-examination-trainer-advanced-light-skin-tone` },
  { fiche: 'palpation-mammaire', title: 'Palpation mammaire', sub: 'Limbs & Things, page en anglais', url: `${LT}40201-advanced-breast-examination-trainer-light-skin-tone` },
  { fiche: 'palpation-testiculaire', title: 'Palpation testiculaire', sub: 'Limbs & Things, page en anglais', url: `${LT}60951-clinical-male-pelvic-trainer-cmpt-mk-2-advanced-light-skin-tone` },
];
// Vrai pour toute adresse qui mène à public/documents, même écrite autrement (%64ocuments, //documents)
export function isDocumentPath(pathname) {
  let p = pathname;
  try { p = decodeURIComponent(p); } catch { return true; }
  return /^\/+documents(\/|$)/i.test(p.replace(/\\/g, '/'));
}

export const STATIONS = [
  {
    id: 'otoscopie-1', fiche: 'otoscopie',
    title: 'Otoscopie', sub: 'Baisse de l\'audition, 52 ans', sdd: 'SDD 140, baisse de l\'audition / surdité',
    contexte: 'Vous êtes interne en médecine générale et vous recevez aujourd\'hui Monsieur DANIEL, âgé de 52 ans, qui consulte pour une baisse de l\'audition de l\'oreille droite.',
    devez: ['Réaliser une otoscopie chez ce patient.', 'Présenter vos conclusions et proposer la conduite diagnostique adaptée à la situation.'],
    pas: ['Interroger le mannequin.'], note: PS,
    grille: [...OTO('Recueille le consentement du patient', 'Mobilise le pavillon vers le HAUT et l\'arrière pour redresser le conduit auditif de l\'adulte'),
      'Identifie le bouchon de cérumen à droite',
      'Évoque une surdité de transmission droite en rapport avec l\'obstruction du conduit auditif externe (bouchon de cérumen)',
      'Propose une extraction adaptée du bouchon et une réévaluation de l\'audition'],
  },
  {
    id: 'otoscopie-2', fiche: 'otoscopie',
    title: 'Otoscopie', sub: 'Écoulement de l\'oreille, 3 ans', sdd: 'SDD 154, otorrhée',
    contexte: 'Vous êtes interne aux urgences pédiatriques. Vous recevez Lucas, âgé de 3 ans, accompagné de sa mère, qui consulte pour un écoulement de l\'oreille droite apparu ce matin. Sa mère rapporte une fièvre depuis 48 heures, associée à des douleurs de l\'oreille droite. Vous disposez d\'un mannequin standardisé permettant de réaliser une otoscopie.',
    devez: ['Réaliser un examen clinique ORL adapté à la situation, en particulier une otoscopie sur le mannequin.', 'À partir des constatations cliniques, proposer votre diagnostic et la prise en charge thérapeutique adaptée.'],
    pas: ['Interroger le mannequin.'], note: PS,
    grille: [...OTO('Recueille le consentement du patient et des parents', 'Mobilise le pavillon vers le BAS et l\'arrière pour redresser le conduit auditif de l\'enfant'),
      'Identifie un tympan DROIT inflammatoire, congestif, avec une perforation',
      'Pose le diagnostic d\'otite moyenne aiguë purulente perforée',
      'Prescrit une antibiothérapie générale adaptée : amoxicilline en première intention',
      'Précise la posologie et la durée : 80 mg/kg/jour pendant 10 jours',
      'Prescrit une prise en charge antalgique adaptée',
      'Explique les précautions (oreille au sec) et les signes d\'alerte, et organise une réévaluation clinique'],
  },
  {
    id: 'toucher-rectal-1', fiche: 'toucher-rectal', title: 'Toucher rectal', sub: 'Troubles urinaires, 68 ans', sdd: 'SDD 95, découverte d\'une anomalie au toucher rectal',
    contexte: 'Vous êtes interne en médecine générale et vous recevez aujourd\'hui Monsieur R., un patient de 68 ans sans antécédent particulier, qui vous consulte pour des troubles urinaires du bas appareil évoluant depuis plusieurs mois.',
    devez: ['Réaliser le toucher rectal sur le mannequin.', 'Décrire à haute voix le résultat à la suite de l\'examen.', 'Énoncer les examens complémentaires à prescrire en première intention.'],
    pas: ['Réaliser d\'interrogatoire.', 'Réaliser une prise en charge thérapeutique.'], note: PS,
    grille: ['Se présente ET réalise l\'identitovigilance',
      'Explique l\'indication du geste ET brièvement en quoi il consiste : inspection puis insertion de l\'index dans l\'anus',
      'Explique que le geste ne présente pas de contre-indication mais peut être inconfortable, et qu\'il est possible d\'arrêter à tout moment',
      'Demande le consentement du patient',
      'Déclare qu\'il place le patient en position genupectorale OU en décubitus latéral gauche OU en décubitus dorsal, genoux pliés et écartés (position gynécologique)',
      'SHA en 7 étapes ET gants non stériles ET vaseline',
      'Inspecte la marge anale après avoir déplié les plis radiés ET recherche (au moins 1) : hémorroïde externe, fissure, abcès, marisques, thrombose hémorroïdaire externe, masse, condylomes',
      'Prévient le patient et insère uniquement l\'index',
      'Examine la paroi du rectum dans son ensemble, avec une rotation à 360°',
      'Indique l\'absence de fécalome ET l\'absence de nodule suspect du rectum',
      'Recherche une douleur à la palpation de la prostate',
      'Décrit une palpation anormale de la prostate : irrégulière, indurée, pierreuse OU nodulaire',
      'Décrit que la lésion suspecte est située au lobe droit',
      'Déclare suspecter un cancer de la prostate (ou néoplasie, tumeur, lésion maligne prostatique)',
      'Propose le dosage du PSA ET une IRM prostatique avant les biopsies (point validé si seuls le PSA et l\'IRM sont évoqués ; pas de point si les biopsies sont évoquées sans parler de l\'IRM au préalable)',
      'Propose des ponctions-biopsies prostatiques (au moins 1 élément sur 3) : voie transrectale, 6 biopsies systématiques par lobe, biopsies ciblées grâce à l\'IRM'],
  },
  {
    id: 'palpation-mammaire-1', fiche: 'palpation-mammaire', title: 'Palpation mammaire', sub: 'Masse du sein, 58 ans', sdd: 'SDD 164, anomalie de l\'examen clinique mammaire',
    contexte: 'Vous êtes interne de médecine générale au cabinet. Madame ELOI, âgée de 58 ans, consulte pour une masse du sein gauche découverte il y a deux mois, qui augmente progressivement de volume.',
    devez: ['Réaliser un examen clinique mammaire complet chez cette patiente.', 'Proposer les examens complémentaires nécessaires à l\'exploration de l\'anomalie constatée.'],
    pas: ['Interroger le mannequin.', 'Établir un diagnostic.'], note: PS,
    grille: [...SEIN, 'Identifie les caractères cliniques suspects de malignité', 'Prescrit une mammographie bilatérale ET une échographie mammaire avec exploration axillaire'],
  },
  {
    id: 'palpation-mammaire-2', fiche: 'palpation-mammaire', title: 'Palpation mammaire', sub: 'Petite boule dans le sein, 24 ans', sdd: 'SDD 164, anomalie de l\'examen clinique mammaire',
    contexte: 'Vous êtes interne de médecine générale au cabinet. Madame VASSE, âgée de 24 ans, consulte car elle a découvert fortuitement une petite boule dans son sein droit il y a trois semaines. Elle est inquiète de cette découverte.',
    devez: ['Réaliser un examen clinique mammaire complet chez cette patiente.', 'Proposer les examens complémentaires nécessaires à l\'exploration de l\'anomalie constatée.'],
    pas: ['Interroger le mannequin.', 'Établir un diagnostic.'], note: PS,
    grille: [...SEIN, 'Identifie les caractéristiques cliniques en faveur d\'une lésion bénigne', 'Propose une échographie mammaire ciblée'],
  },
  {
    id: 'gants-steriles-1', fiche: 'gants-steriles', title: 'Gants stériles', sub: 'Avant une ponction lombaire, 28 ans', sdd: '',
    contexte: 'Vous êtes interne aux urgences et vous recevez aujourd\'hui Mme X, 28 ans, chez qui vous suspectez une méningite. Vous devez donc réaliser une ponction lombaire en conditions stériles.',
    devez: ['Mettre des gants stériles.', 'Expliquer la procédure de mise de gants stériles.'],
    pas: ['Réaliser un interrogatoire.', 'Prescrire des examens complémentaires.', 'Expliquer ou réaliser la ponction lombaire.'], note: PS,
    grille: ['Se présente ET réalise l\'identitovigilance',
      'Explique l\'indication des gants stériles : limiter le risque d\'infection, car il s\'agit d\'un geste invasif',
      'Vérifie l\'absence de contre-indication aux gants stériles (allergie au latex)',
      'Retire bijoux et montre, avant-bras dégagés',
      'Réalise un lavage des mains chirurgical (optionnel pour la ponction lombaire) : mouille mains, poignets et avant-bras, coudes inclus ; savon doux ; brosse les ongles ; sèche par tamponnement',
      'Prend une paire de gants de taille adaptée',
      'Vérifie l\'intégrité du paquet et la date de péremption',
      'Ouvre les gants de façon stérile',
      'Friction des mains au SHA pendant 30 secondes (2 min si geste chirurgical)',
      'Réalise correctement les 7 étapes : paumes contre paumes, dos contre paumes, doigts entrelacés, doigts contre doigts, pouces, ongles, poignets',
      'Laisse sécher les mains spontanément',
      'Met les gants sur mains sèches',
      'Respecte l\'asepsie pendant la mise des gants',
      'Vérifie qu\'il n\'existe pas de déchirure',
      'Garde les mains au-dessus de la taille, coudes éloignés du buste'],
  },
];
