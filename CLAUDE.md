# INES : consignes pour travailler sur ce dépôt

INES (Interface numérique d'ECOS et de simulation) est la plateforme des ECOS blancs et des journées procédure d'OMAS Externat. Elle est en ligne et sert à de vrais étudiants : toute modification de `main` part en production.

## Conventions
- Réponses en français, tutoiement, style naturel, **jamais de tirets cadratins**.
- Dans l'interface, les membres de l'organisation sont « les organisateurs » (onglet de connexion « Organisateurs »), pas « l'équipe ». « L'équipe de la journée » désigne les bénévoles et les évaluateurs.
- Commits avec l'auteur « OMAS » : `git -c user.name="OMAS" -c user.email="omas@users.noreply.github.com" commit`.
- Données personnelles (noms, e-mails, notes, codes) : jamais dans le dépôt, jamais dans une capture partagée. Pour les démonstrations, utiliser `scripts/demo` (données fictives, en local seulement).
- Pour un changement visible ou risqué : une branche, puis une pull request. La fusion dans `main` déploie. Après un push sur `main`, vérifier le déploiement : `gh api repos/SleepingRoomer/omas-ecos/commits/<sha>/check-runs` (contrôle « Workers Builds »).
- GraphQL n'est pas disponible depuis les sessions Claude : créer les pull requests avec `gh api repos/SleepingRoomer/omas-ecos/pulls -f title=… -f head=… -f base=main -F body=@fichier`.

## Technique
- Cloudflare Workers + Hono (`src/`) + D1 (SQLite), interface en modules JS sans compilation (`public/js/`), routes en `#/...`. Logique partagée serveur et navigateur : `public/js/shared.js` (notes, contrôles qualité), `planning-shared.js` (planning, rotation, vœux), `jp-shared.js` (journées procédure).
- Formule gratuite : 50 requêtes D1 et 50 appels sortants par exécution, 100 paramètres par requête (utiliser `multiInsert` et `batch` de `src/index.js`). Les calculs lourds (onglet Analyse) se font dans le navigateur.
- Migrations : `migrations/00xx_*.sql`. En production, elles sont collées à la main dans la console D1 (une instruction par ligne, sans commentaires), donc la table `d1_migrations` de production est vide. Dernière migration : 0018. Le code tolère l'absence des tables récentes (`.catch`).
- Secrets du Worker : `ADMIN_PASSWORD`, `BREVO_API_KEY`, `MAIL_FROM`, `MAIL_FROM_NAME` (facultatif, par défaut « INES · OMAS Externat »). `keep_vars` est activé dans `wrangler.jsonc`.
- Adresse : domaine `inesomas.fr` (acheté chez OVH, DNS confiés à Cloudflare, Custom Domain du Worker ajouté dans le tableau de bord ; aucune route dans `wrangler.jsonc`, sinon le déploiement les écraserait). La variable `SITE_URL` (réglée dans Cloudflare) fixe l'adresse des liens des e-mails et, via `canonicalRedirect` (`src/domain.js`), renvoie les pages de l'ancienne adresse en workers.dev et de www vers elle ; l'API reste servie partout. Le Worker voit tout sauf `js`, `css`, `img`, `fonts`, `fiches` et `sw.js` (`run_worker_first` avec exclusions), qui partent directement des fichiers.
- Liens courts (`src/links.js`, `public/js/liens.js`) : `https://inesomas.fr/jp26` pour une page d'inscription (`#/intervenant/:id`, `#/evaluateur/:id`, `#/benevole/:id`), créés par les organisateurs dans l'onglet Intervenants d'une journée procédure ou l'onglet Bénévoles d'une session. Gardés dans `settings.short_links`. Le Worker répond à `/<mot>` par une petite page avec l'aperçu de partage (titre, description, `img/partage.png`) qui ouvre aussitôt la page d'INES ; un mot inconnu ouvre l'appli. Mots réservés dans `RESERVED`. Image de partage (1200 x 630) régénérable avec `scripts/brand/partage.py` ; balises de partage génériques dans `index.html`.
- Tâches planifiées : `0 16 * * *` (UTC), soit 17 h l'hiver et 18 h l'été à Paris : rappels de la veille, liste d'attente, puis purge des connexions expirées (`src/system.js`, `nightly`) ; `30 * * * *` : offres de la liste d'attente arrivées à échéance (`hourly`). En local : `npx wrangler dev --test-scheduled`, puis POST sur `/cdn-cgi/local/explorer/api/local/scheduled?worker=omas-ecos` avec `{"cron": "30 * * * *"}`.
- Liste d'attente automatique (`src/waitlist.js`) : une place libérée part au premier de la liste avec un délai (24 h, coupé à 3 h avant la convocation, rien en dessous de 2 h de délai). Le délai est dans `candidates.extra.offer_expires_at`.
- Compte rendu des tâches planifiées dans `settings` (clés `cron_last`, `cron_hourly_last`) et sur la page « État du système » de l'admin, qui vérifie aussi les migrations et Brevo.
- Sauvegarde (`src/backup.js`) : le dimanche soir, chaque session en cours ou récente (format du bouton « Télécharger la sauvegarde », réimportable) et l'annuaire de l'équipe vers R2, huit semaines gardées. Inactive tant que le binding `BACKUP` est commenté dans `wrangler.jsonc` (le bucket `omas-ecos-sauvegardes` doit exister avant de l'activer, sinon le déploiement échoue).
- Relances de rédaction (`src/writing.js`) : échéance par étape dans `planning.writing_deadlines`, e-mail à la personne qui reçoit une station, récapitulatif le lundi (tâche du soir) aux rédacteurs et relecteurs, et à l'adresse de réponse des e-mails pour l'équipe.
- Saisie des grilles : ouverte d'après le planning (une heure avant la première convocation du jour, trois quarts d'heure après le dernier tour), ou forcée par `planning.eval_mode` ('auto', 'open', 'closed'). Détail des grilles retenu jusqu'à la fin de la dernière série (`planning.details_embargo`). Tout passe par `src/state.js` (`examState`, `loadExamState`) : ne plus lire `exams.eval_open` directement.
- E-mails : Brevo, un appel pour 200 destinataires, journal dans `mail_log`. Sans clé, rien ne part et le site fonctionne quand même.
- Vidéos des stations (`src/media.js`) : un document de station peut être une vidéo (MP4, MOV, WebM, 95 Mo au plus, limite d'envoi de la formule gratuite). Elle va dans R2 (binding `MEDIA`, bucket `omas-ecos-videos` en juridiction UE, créé le 2026-12-12, d'où `"jurisdiction": "eu"` dans `wrangler.jsonc`), la ligne `station_files` garde la clé (`r2_key`, migration 0016) et `data` reste vide. Envoi en flux (`FixedLengthStream`), lecture avec requêtes partielles (Range, indispensables sur iPad). Une station reprise depuis la banque partage la vidéo : rien n'est effacé dans R2 à la volée, la tâche du soir (`sweepMedia`) retire les vidéos que plus aucune ligne ne cite.
- Hors connexion : `public/sw.js`. Changer le nom du cache (`ines-v42` aujourd'hui) quand les fichiers du front changent beaucoup.
- Sécurité : `public/_headers` (CSP stricte : pas de script ni de police externes, pas de gestionnaire `onclick` en ligne).

## Identité (charte complète dans le projet claude.ai « OMAS », document `claude/INES_charte.md`)
- Bleu OMAS `#2D2F84`, turquoise `#00A09A` (petit texte : `#00807B`), lavande `#ABACCE` pour l'ombre portée, fond blanc. Jetons CSS dans `public/css/style.css` (`--a`, `--b`, `--b-ink`, `--lav`…).
- Police Rethink Sans, servie par le site (`public/fonts/`, licence OFL).
- Logo : « INES » avec le S en dix bandes (cinq bleues, cinq turquoise). Fichiers dans `public/img/`, régénérables avec `scripts/brand/logo.py`.
- Les plaques A1 à B5 restent dans l'application comme signalétique des salles, mais ne sont plus le logo.

## Tests
- `npm test` (node:test, sans dépendance) : notes, rangs, rotation, horaires, heure de Paris et heure d'été, vœux et attribution, fenêtres de saisie, embargo, liste d'attente, et lecture de chaque fichier. Lancés par GitHub (`.github/workflows/tests.yml`) à chaque push et pull request.
- Pour bloquer un déploiement raté : dans Cloudflare, Workers & Pages, omas-ecos, Settings, Build, mettre `npm test` en Build command.
- Toute nouvelle règle qui dépend de l'heure va dans `planning-shared.js`, avec son test.

## Répétition avec des données fictives (en production aussi)
- Panneau en bas de l'onglet Réglages d'une session (`public/js/repetition.js`, routes dans `src/demo.js`) : stations d'exemple (contenu de `scripts/demo/stations.mjs`), export HelloAsso fictif à importer, bénévoles et évaluateurs fictifs, grilles simulées, et « Tout retirer ».
- Règle : tout ce qui est fictif a une adresse en `@exemple.org` (aucun e-mail ne part, grilles simulées seulement pour ces candidats, nettoyage par adresse). Noms et titres sans « (fictif) » ni « (exemple) » : les stations d'exemple portent `demo: 1` dans leur contenu (les anciennes, « (exemple) » en fin de titre, sont toujours reconnues). Ne jamais simuler ni supprimer autre chose.

## Travailler en local
```bash
npm install
echo "ADMIN_PASSWORD=test-admin" > .dev.vars
npx wrangler d1 migrations apply omas-ecos --local
npm run dev                      # http://localhost:8787
node scripts/demo/seed.mjs       # données fictives : session du jour, 80 candidats, 148 grilles
python3 scripts/demo/shots.py    # captures dans scripts/demo/shots/
```
Pour repartir d'une base vide : arrêter le serveur, supprimer `.wrangler/state`, relancer la migration locale.

## Responsable de rédaction, réserve et suivi des stations
- Responsable de rédaction : un rédacteur (table `people`) désigné par les organisateurs (page Rédacteurs et relecteurs, `PUT /people/:id/lead`, liste dans `settings.redaction_leads`). Sa session reste `auteur` avec `lead: true` (calculé à chaque requête) ; `need('admin', 'lead')` lui ouvre les routes des stations, de la banque et de l'annuaire des rédacteurs, et `stationRights` le traite comme un organisateur. Jamais les candidats, les notes, les bénévoles ni les réglages. Espace : `#/redaction/stations`, `/reserve`, `/suivi`, `/banque`, `/personnes` (`public/js/redaction.js`).
- Réserve de stations (`src/redaction.js`) : circuit complet comme une session (attribution, étapes, e-mail d'arrivée, récapitulatif du lundi). Ses échéances sont des délais en jours par étape (`writing_deadlines` du planning de la réserve, nombres entiers), comptés depuis l'arrivée de la station à l'étape (`step_at`, dernier passage non commentaire de `reviews`) ; `stepDeadline` accepte les deux formes. Toujours écrire la ligne de `reviews` avant `notifyStepLater`, sinon l'e-mail annonce l'échéance de l'étape précédente.
- Réserve de stations : une session cachée (`settings.reserve_exam`, créée au premier besoin) où l'on écrit des stations hors session (emplacements R1, R2…, `played = 0`). Exclue de `GET /exams`. On la reprend dans une salle avec la banque (`copy-from`). `#/admin/reserve` pour les organisateurs.
- Supprimer une station (bouton « Supprimer » de l'onglet Stations et de la réserve, `DELETE /stations/:id`) : seulement sans grille saisie ; ses affectations de bénévoles et les connexions à sa salle partent avec elle. Noté au journal, y compris pour le responsable de rédaction.
- Suivi (`public/js/suivi.js`, `#/admin/suivi`, `#/redaction/suivi`) : à partir de `/bank`, par lignée de station : domaines ECOS, disciplines, croisement des deux, les 356 situations de départ (`public/js/sdd.js`, liste nationale en cinq familles) et l'équilibre d'une session. La SDD d'une station reste un champ libre (`identite.sdd`), lu par `sddNumbers` (« 161. Douleur thoracique », « 161, 162 » ou un libellé).

## Bénévoles des journées procédure
- `src/benevoles-jp.js`, `public/js/benevoles-jp.js`, migration 0017 (table `jp_benevoles`, colonnes `jp_days.benevoles_open` et `benevole_posts`). À ne pas confondre avec les bénévoles des sessions d'ECOS (`src/benevoles.js`, tables `volunteers` et `volunteer_signups`).
- Les postes sont libres : `benevole_posts` = `[{ id, name, count }]`, `count` étant le nombre voulu par demi-journée (`cleanPosts` garde les identifiants, les placements s'y réfèrent). Formulaire public `#/benevole-jp/:id` (lien court possible), ouvert seulement s'il y a au moins un poste.
- Placement dans `jp_benevoles.assign` = `{ <id du créneau>: <id du poste> }`, enregistré à chaque choix (`PATCH /jp-benevoles/:id`). Couverture calculée par `benevoleCover` (jp-shared.js, testée). L'étape « Bénévoles » de la vue d'ensemble n'apparaît que si des postes sont définis.

## Équipe, journal, RGPD, réclamations
- Comptes nominatifs (`src/team.js`, table `team_members`, migration 0014) : un code par membre, gardé sous forme d'empreinte. La session admin porte `subject_id` = id du membre (NULL avec le mot de passe commun, qui reste un accès de secours qu'on peut refuser). Journal des actions sensibles dans `audit_log` (middleware `auditMiddleware`, libellés dans `ACTIONS`) : jamais le contenu des requêtes.
- RGPD (`src/rgpd.js`) : à l'anonymisation, l'empreinte salée de l'e-mail reste dans `candidates.extra.email_hash` pour la progression. Purge chaque soir : bénévoles inactifs depuis N ans, adresses du journal des e-mails, listes d'attente passées. Durées dans `settings` (clé `rgpd`), affichées sur la page publique `#/confidentialite`. Le sel est dans `settings.hash_salt` : ne jamais l'afficher ni le changer.
- Réclamations (`src/claims.js`, table `claims`) : une par station et par candidat, pendant `planning.claims_days` jours après la fin de la dernière série (`claimsWindow`). Une réclamation acceptée peut corriger des items dans toutes les grilles du passage ; la note est recalculée avec `computeScore`.
- Import des inscrits : `guessColumns` (shared.js) reconnaît les exports HelloAsso (participant plutôt que payeur). Réimporter le même fichier ne crée pas de doublon (e-mail + nom) et passe en annulé les billets remboursés.

## Repérer le bon candidat dans la salle
- Les candidats sont anonymes pour les évaluateurs : `/eval/context` ne renvoie ni nom ni prénom, l'écran de salle et les étiquettes n'affichent que le numéro (ou « Série x, place y » s'il n'est pas encore numéroté). Ne pas réintroduire de nom côté évaluateur.
- Étiquettes à coller sur la blouse (`public/js/etiquettes.js`, lien dans l'onglet Accueil) : numéro, prénom, circuit de départ en couleur, QR code vers `#/q/<numéro>` qui ouvre la grille chez l'évaluateur connecté à sa salle.
- Écran de l'évaluateur : « Dans ta salle en ce moment » et « Ensuite » (`roomNow`), et confirmation avant d'enregistrer la grille d'un candidat pas encore passé dans la salle ou convoqué un autre jour (`gridCheck`).
- Émargement vu depuis la salle : `/eval/context` et `/eval/presence` (relu toutes les 30 s) donnent seulement « a émargé » ou non. `presenceHint` (planning-shared.js) ne propose « Noter absent » qu'après `ABSENCE_GRACE_MIN` minutes de tour, avec confirmation ; jamais d'absence automatique. Une vraie grille enregistrée pour un candidat non émargé le marque présent (arrivé à la dernière minute). Noté absent puis émargé : signalé dans la salle et au scan de l'accueil (`absent_in`).
- Onglet En direct : « Grilles à vérifier », enregistrées avant le passage prévu du candidat (`passageInRoom`). Une grille erronée se supprime depuis le bulletin du candidat (vue de l'équipe).

## Chrono de la série
- Un bénévole dédié, distinct de l'accueil, tient le chrono : poste `chrono` du planning des salles (`POSTS`), bouton « Ouvrir le chrono » dans son espace (`#/chrono`), droits vérifiés par `holdsChrono` (src/benevoles.js). En secours, l'accueil (`#/conduite`, code d'accueil) ou les organisateurs (`#/admin/session/:id/conduite`, bouton dans En direct) lancent aussi chaque tour : « Lancer le tour N », « Lancer la pause », « Lancer le débrief », « Terminer la série ». État dans `planning.live` (`day`, `series`, `round`, `phase`, `started_at`), route `POST /exams/:id/live`, lecture `GET /live`. Règles `liveClock`, `nextLiveStep`, `liveSeat` dans planning-shared.js (testées).
- Bandeau `#live-clock` en haut des écrans (évaluateurs, accueil, bénévoles, projection, En direct) : relu toutes les 15 s, décompte à la seconde avec l'écart d'horloge du serveur, vibration à la fin d'un tour chez l'évaluateur. Quand un tour est lancé, « Dans ta salle en ce moment » suit le tour lancé et non l'horaire prévu (retards absorbés). Sans chrono lancé, tout suit le planning comme avant.

## Le déroulé dans l'espace de chacun
- `public/js/guide.js` : `guideSection(box, profils, { planning, open })`, un bloc repliable avec le film (mêmes scènes que la page « Une session étape par étape » du dépôt ines-presentation), l'essentiel et la FAQ du profil. Profils : `etudiant` (espace étudiant), `evaluateur` (vouvoiement ; salle et espace bénévole), `ps`, `benevole` et `accueil`. Animations en CSS préfixées `.gd-stage`.

## Accueil, réserve et tableau de bord
- Code d'accueil (onglet Accueil, `planning.accueil_code`) : donné à l'étudiant qui tient l'accueil, onglet « Accueil » de la page de connexion. Session `accueil` (subject_id = id de la session), valable la veille et pendant les jours de la session. Elle ne voit que l'émargement, les étiquettes et le brief des circuits de sa session (`/exams/:id/planning` sans e-mail, téléphone ni vœux ; `/checkin` et `/presence` limités à sa session). Un nouveau code déconnecte l'ancien.
- Brief des circuits (`briefView` dans `public/js/accueil.js`, `#/brief` pour l'accueil, `#/admin/session/:id/brief` pour l'équipe) : par série, circuit et salle de départ de chacun, salle après la pause, consignes.
- PS ou PSS de réserve : poste `reserve` dans `assignments` (`POSTS` de `src/benevoles.js`), au moins un par demi-journée dès qu'une station a un PS ou un PSS ; compté dans la couverture du planning des salles et signalé au tableau de bord. De même, un poste `chrono` par demi-journée (un bénévole logistique, pas celui de l'accueil).
- Tableau de bord (`src/dashboard.js`, `public/js/dashboard.js`) : premier onglet d'une session. Liste « À faire » calculée côté serveur (stations, créneaux, numéros, convocations, postes à pourvoir, réserve, accueil, code d'accueil, impressions, salles prêtes, réclamations, anonymisation), compteurs, et l'équipe de chaque demi-journée.
- `PUT /exams/:id/planning` ne réécrit jamais `accueil_code`, `materiel_check` ni `materiel_common` (gérés par leurs propres routes).

## Messages aux salles et avis de l'équipe
- Messages aux salles (`src/messages.js`, panneau en haut d'En direct) : gardés dans `planning.broadcasts` (20 derniers), visibles 45 minutes ou jusqu'à « Retirer ». Bandeau `#broadcast` (index.html) relu toutes les 30 secondes par `app.js` chez les évaluateurs (toutes les salles ou la leur), l'accueil, les bénévoles (et leur salle du jour) et l'écran de projection. « Vu » le masque sur l'appareil.
- Avis de l'équipe : dans l'espace bénévole dès la fin de sa première demi-journée (deux notes, « reviendrais-tu ? », un mot libre), gardé dans `volunteer_signups.prefs.feedback`. Résumé sans nom dans Analyse (`/exams/:id/team-feedback`). Merci automatique le lendemain de sa dernière demi-journée (`teamThanks` dans `src/mail.js`, tâche du soir, `mail_log` kind `merci_benevole`), avec ses grilles saisies, sa salle et son rôle.

## Matériel et impressions
- Onglet Matériel d'une session (`public/js/materiel.js`) : en haut « À imprimer » (étiquettes, vignettes, fiches codes, grilles papier de secours, documents, planning, signalétique, avec les quantités), puis le matériel commun (liste proposée par zone, modifiable, gardée dans `planning.materiel_common`), puis le matériel des stations. Cases à cocher dans `planning.materiel_check` (clés `print|…`, `commun|…`, `<salle>|<article>`).
- Pages d'impression : `#/admin/session/:id/imprimer-vignettes`, `-grilles`, `-documents`, `-signaletique` (`public/js/printables.js`).

## Bénévoles et évaluateurs
- Une même table (`volunteers`, `volunteer_signups`) et deux liens publics : `#/benevole/:id` (externes : PS, PSS, logistique, évaluateur ; une demi-journée par jour) et `#/evaluateur/:id` (médecins et internes : disciplines préférées, journée entière possible). Pas d'attestation pour l'instant (retirée du formulaire, du matériel et des réglages). La piste est dans `volunteer_signups.prefs` (JSON, migration 0013) ; sans la colonne, l'inscription passe quand même.
- Les évaluateurs sont vouvoyés dans les e-mails et le formulaire ; les bénévoles tutoyés.

## Intervenants des journées procédure
- Recrutement dans INES, à la place du Google Form (`src/intervenants.js`, `public/js/intervenants.js`, table `jp_intervenants`, migration 0015) : lien public `#/intervenant/:id`, ouvert par la case « Inscriptions ouvertes » de l'onglet Intervenants (`jp_days.intervenants_open`). Chacun donne spécialité (liste des DES de `SPECIALTIES` dans shared.js, ou « Autre » à préciser), statut (1re à 4e année d'internat, docteur junior DJ1 ou DJ2 pour les 5e et 6e années, CCA / Assistant, ou « Autre » à préciser), demi-journées (les créneaux de la journée) et gestes souhaités (codes d'ateliers ou `any`). Renvoyer le formulaire avec la même adresse met à jour sa réponse. Tutoiement.
- Onglet Intervenants : un à quatre intervenants par atelier (`intervenants` dans le contenu de l'atelier, 1 par défaut, réglé pour tous ou atelier par atelier, `PUT /jp/:id/intervenants/need`), créneau par créneau (★ = a demandé ce geste), « Compléter automatiquement », export CSV, « Prévenir les intervenants placés » (e-mail `intervenant_planning`). L'affectation est gardée dans `jp_slots.animators` (`{code: "Prénom Nom, Prénom Nom", _ids: {code: [ids]}}`, toujours lu avec `atelierTeam` de jp-shared.js, car les anciennes lignes ont un seul id) : les plannings imprimés reprennent les noms ; Groupes et rotations les affiche en lecture seule ; d'anciens noms tapés à la main peuvent rester, sans lien avec un inscrit (« saisi à la main »), et se retirent dans l'onglet Intervenants.
- RGPD : effacés avec la durée des bénévoles (`volunteer_years`) après la dernière journée.

## Vœux de créneau des journées procédure
- `src/voeux-jp.js`, `public/js/voeux-jp.js`, migration 0018 (`jp_participants.wishes`, `wishes_at`). Panneau en haut de l'onglet Inscrits et créneaux, formulaire dans l'espace de l'inscrit. Règles dans jp-shared.js (`cleanWishRules`, `checkJpWishes`, testées), calcul commun avec les ECOS (`solve` dans matching.js).
- Réglages dans `settings`, clé `jp_wishes:<id>`. Sans cette ligne, la journée n'utilise pas les vœux et chacun voit son créneau dès qu'il est placé. Avec elle, le créneau reste caché jusqu'à la publication (`jpSlotVisible`).
- Envoi automatique du code (`auto_invite` dans les réglages des vœux, `autoInvite`) : à l'ouverture, puis à chaque inscrit ajouté ou dont on complète l'adresse tant que les vœux sont ouverts. Une fois par inscrit (`mail_log`), jamais à un doublon (même nom, même adresse : `autoInvitees`, testé). Tant que la case n'a pas été enregistrée, rien ne part seul.
- Lieu de la journée : `settings`, clé `jp_place:<id>` (onglet Réglages), montré à l'inscrit et dans les e-mails des vœux. On n'annonce aux inscrits que l'heure de convocation (`CONVOCATION_MIN`, 30 min avant le début, dans `rotation`) ; début et fin des ateliers restent côté organisateurs, puis dans le parcours une fois les groupes formés.
- E-mails envoyés seulement sur clic : `voeux_invitation` et `voeux_creneau` (une fois par inscrit, `mail_log.ref` = `jpp<id>`, plus le créneau pour l'annonce), `voeux_relance` (sans réponse).

## Convocation en PDF
- `public/js/convocation-pdf.js` : bouton « Télécharger ma convocation » dans l'espace de l'étudiant et de l'inscrit, avec le QR code d'émargement (`qr-emargement.js`) (journées procédure : seulement l'heure de convocation, puis groupe et parcours une fois publiés). PDF écrit dans le navigateur, sans bibliothèque ni passage par le serveur. Polices standard du PDF : `pdfText` retire emojis et accents qu'elles ne savent pas écrire (testé).

## Émargement des journées procédure
- `src/emargement-jp.js`, `public/js/emargement-jp.js`, migration 0021 (`jp_participants.checkin`, `checked_in_at`). Le QR code de la convocation ouvre `#/emargement/<jeton>`, réservé à l'équipe : il ne contient que le jeton, distinct du code d'accès, et reste le même après un échange de créneau. Onglet Émargement : liste par créneau et code d'accueil (`settings`, clé `jp_accueil:<id>`).
- Le code d'accueil s'entre dans le même onglet de connexion que celui des ECOS et ouvre un compte `accueil_jp` (subject_id = id de la journée) : émargement de sa journée seulement, sans e-mail ni téléphone. Valable la veille et pendant la journée. Sans la migration, pas de QR code, le reste marche.
- Le même code sert aux bénévoles de la rotation : page `#/rotation` (`public/js/rotation-jp.js`, `GET /jp/:id/rotation`), en lecture seule, avec le tour en cours d'après les horaires prévus (`rotationNow`, testé), le tableau, les intervenants par atelier et la liste de chaque groupe avec les présents.

## Changement de créneau par un organisateur (journées procédure)
- Bouton « Changer de créneau » sur chaque ligne de la liste des inscrits (fenêtre `askMove` dans `jp.js`, rien n'est enregistré avant la confirmation) : `src/changer-jp.js`, appelé par `PATCH /participants/:id` avec `slot_id`. Sans migration. Refusé si le créneau est complet (`jpCapacity`, seulement si la journée a des vœux), sauf `over`, demandé après confirmation ; refusé aussi si l'inscrit a bougé depuis l'affichage (`from`).
- Groupes déjà formés sur le créneau d'arrivée : l'inscrit rejoint le moins rempli (`freeGroup`, testé), sans reformer les autres. Sa demande d'échange ouverte est fermée. E-mail (`echange_jp`, vaut annonce) seulement au clic sur « prévenir » et si les créneaux sont publiés.
- Bouton « Changer de groupe » (groupes formés) : fenêtre `askGroup` (`public/js/changer-groupe-jp.js`), effectif et noms de chaque groupe lus au clic dans `/jp/:id/plan`. `PATCH /participants/:id` avec `group_no` sans `slot_id`, `moveGroup` et `groupError` (testé). Les autres inscrits ne bougent pas, les effectifs ne sont pas rééquilibrés, un binôme n'est pas défait. « Reformer les groupes » efface ces changements.

## Échanges de créneau des journées procédure
- `src/echanges-jp.js`, `public/js/echanges-jp.js`, table `jp_swaps` (migration 0019). Réglages dans `settings`, clé `jp_swaps:<id>` : fermés par défaut, puis jusqu'à 48 h avant la première des deux convocations (`cleanSwapRules`, `jpSwapWindow`, testées). Jamais avant la publication des créneaux.
- Plus simple que les ECOS : pas de proposition à une demande incompatible. Une demande est montrée sans nom aux seuls inscrits des créneaux recherchés ; sans créneau recherché, elle ne s'accepte qu'avec son code. Accepter échange créneau et groupe en une transaction, sans seconde confirmation. Appliquer une nouvelle attribution annule les demandes ouvertes.
- E-mail `echange_jp` aux deux inscrits (réglage `auto_swap`, commun avec les ECOS) ; il vaut annonce du créneau.

## Binômes des journées procédure
- `src/binomes-jp.js`, `public/js/binomes-jp.js`, table `jp_duos` (migration 0020). Réglages dans `settings`, clé `jp_duos:<id>` : fermés par défaut, date limite obligatoire. Possible après la publication des créneaux et tant que les groupes ne sont pas formés (`jpDuoWindow`).
- Deux inscrits du même créneau, par code accepté, un seul binôme par personne. `formGroups` (testé) place les binômes d'abord, puis chacun dans le groupe le moins rempli.
- `syncDuos` annule un binôme dès que les créneaux diffèrent, qu'une inscription est annulée ou supprimée. L'autre est prévenu (`binome_jp`, réglage `auto_swap`) après un échange ou un changement fait sur un inscrit, pas après une opération en masse.

## Après une journée procédure (absents, retours, projet)
- `src/apres-jp.js`, `public/js/apres-jp.js`, règles dans `public/js/apres-jp-shared.js` (testées), migration 0024 (`jp_suivi`, `jp_retours`). Sans la migration, tout marche comme avant.
- Absents : non émargés dont la demi-journée est finie. Jamais bloqués tout seuls, c'est l'organisateur qui excuse ou bloque (onglet « Après la journée »). Un inscrit bloqué ne reçoit que la page de justification : `need` refuse toute route qui n'accepte pas `bloque`. L'émarger après coup le débloque (`isBlocked`).
- Présents : le retour, envoyé une fois, ouvre les fiches procédures aussitôt (`fichesOpen`). Un absent excusé les a sans retour, même si les points clés ne sont pas publiés. `jp_retours` ne garde ni la personne ni l'heure : ne jamais ajouter de lien vers l'inscrit, c'est promis dans le formulaire. Seul `jp_suivi.projet` est nominatif (demande à être recontacté).

- Stations d'entraînement de l'onglet des fiches : `src/stations-fiches-data.js`, ouvertes comme les fiches (`fichesOpen`), jamais dans `public/`. Les PDF (`DOCUMENTS`) sont dans `public/documents/`, fermé en direct (`isDocumentPath`) et servi par `/api/fiches/documents/:id`. Ni consigne de mannequin, ni document d'intervenant, ni image sans droits.
- `MANNEQUINS` (même fichier) : simples liens vers les pages des fabricants (Adam,Rouilly AR402, mannequin officiel d'otoscopie, puis Medprint et Limbs & Things), rien n'est copié.
- E-mail « fiches disponibles » : `src/fiches-mail.js`, bouton de l'onglet « Après la journée » (`POST /jp/:id/fiches-mail`), jamais automatique, une fois par personne (`mail_log`, type `fiches_jp`). Aux présents et aux excusés dont les fiches sont ouvertes, jamais aux absents bloqués ou à décider.
- E-mail aux absents : `src/absence-mail.js`, bouton du même onglet (`POST /jp/:id/absence-mail`), une fois par personne (type `absence_jp`), seulement aux bloqués sans justification. Ton bienveillant, à garder.

## Suivi des échanges et des binômes
- Onglet « Échanges et binômes » d'une journée procédure : `src/demandes-jp.js`, `public/js/demandes-jp.js`, calculs dans jp-shared.js (`requestCounts`, `swapDemand`, `swapMatches`, testés). Lit `jp_swaps` et `jp_duos` ; la fin d'une demande et sa raison sont dans `jp_request_log` (migration 0022).
- Toute action qui ferme une demande relève les demandes ouvertes avant (`openRequests`) puis note la raison après (`logClosed`), sans jamais bloquer l'action. Les codes n'apparaissent pas dans le suivi. Supprimer un inscrit efface aussi ses demandes.

## Affiches des ateliers
- Imprimées (`printPosters` dans `jp.js`, `.poster` dans `style.css`) ou enregistrées en PDF (`public/js/affiches-pdf.js`, une image par page dessinée dans le navigateur, à cause des emojis). Les deux mises en page doivent rester identiques.

## Supprimer un atelier
- Onglet Ateliers d'une journée procédure (`DELETE /ateliers/:id`, organisateurs) : retire aussi le code de l'atelier de `jp_slots.animators` et des souhaits des intervenants. Supprimer un atelier actif, ou changer « actif », remet les groupes à former (`group_no` à NULL). Les ateliers sont alors renumérotés de P1 à Pn, actifs d'abord (`renumberAteliers`, testé), et les placements et souhaits des intervenants suivent, car le code leur sert de clé.

## Règles métier à ne pas casser
- Grille : chaque item d'aptitude vaut 1 point (observé ou non, jamais de demi-point) ; la communication se note par quart de point (0, 0,25, 0,5, 0,75, 1). L'éditeur ne propose plus de choisir les points, le serveur les remet à 1 tant qu'aucune grille n'est saisie.
- Pas de calibration par station : tout est expliqué au briefing, une heure avant la première série (textes des formulaires et e-mails). La vue de calibration reste dans le code mais n'est plus proposée.
- Note d'une station = (points des aptitudes + communication) ÷ maximum × 20. La performance globale ne compte pas. En binôme, moyenne des grilles ; l'étudiant voit « ½ » pour un item coché par un seul des deux évaluateurs, avec la légende au-dessus des items. Rang provisoire entre candidats complets, ex aequo au même rang.
- Rotation ECOS : places 1 à 5 sur le circuit A, 6 à 10 sur le B, changement de circuit à la pause (`rotationFor`). Tours de 10 min, pause de 10 min après 5 tours, débrief de 30 min.
- Vœux : idéal, possible, impossible ; au moins 6 possibles, au plus 3 idéaux. Attribution par flot de coût minimal, tirage reproductible.
- Circuit de rédaction : rédaction, relecture pair, relecture experte, puis corrections et validation. Le test au chronomètre par un externe est facultatif : l'expert (« Valider et faire tester ») ou le rédacteur en corrections peut le demander (`FLOW` dans `src/index.js`).
- Journées procédure : créneaux à 9 h et 14 h, ateliers de 20 min et 5 min de transition, autant de groupes que d'ateliers, le groupe g commence à l'atelier g. Pauses prière réglées dans Groupes et rotations (`PUT /jp/:id/breaks`, gardées dans `settings`, clé `jp_breaks:<id>`) : jamais avant l'heure indiquée, à la fin du tour en cours, pour tous les groupes (`rotation`). Les heures saisies passent par `parseTime` (« 14h » devient 14:00).

## Prochains chantiers (détail dans `claude/ECOS_feuille_de_route.md` du projet)
Faits : lot 1 (embargo, saisie d'après le planning, État du système, purge), inscription des évaluateurs, liste d'attente automatique, tests, nom d'évaluateur choisi dans une liste, relances de rédaction, sauvegarde hebdomadaire.
Aussi faits : RGPD (progression après anonymisation, durées de conservation, page publique), comptes nominatifs et journal, réclamations, import HelloAsso.
Mis de côté pour l'instant : SMS de rappel, sauvegarde R2 (le code est prêt mais inactif).
