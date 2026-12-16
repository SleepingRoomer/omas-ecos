// Tableau de bord d'une session : une ligne par chantier, avec où il en est et ce qu'il reste à y faire.
import { api, esc, longDate } from './ui.js';

const LINKS = { systeme: '#/admin/systeme' };
const go = (exam, tab) => LINKS[tab] || `#/admin/session/${exam.id}/${tab}`;
const bar = (got, need) => `<span class="db-bar"><i style="width:${need ? Math.round(Math.min(1, got / need) * 100) : 0}%"></i></span>`;
const pl = (n, one, many) => `${n} ${n > 1 ? many : one}`;

export async function dashboardTab(box, exam) {
  const D = await api(`/exams/${exam.id}/dashboard`);
  const C = D.candidats; const S = D.stations; const M = D.materiel;
  const when = D.phase === 'sans-date' ? 'Pas encore de date'
    : D.phase === 'avant' ? (D.until === 1 ? 'C\'est demain' : `J-${D.until}`)
      : D.phase === 'pendant' ? 'En cours' : 'Terminée';
  const staffNeed = D.benevoles.reduce((a, b) => a + b.need, 0); const staffGot = D.benevoles.reduce((a, b) => a + b.got, 0);
  const todoOf = (g) => D.todo.filter((t) => (t.group || 'general') === g);
  const general = todoOf('general');

  // les chantiers, dans l'ordre de la préparation ; « ok » : la phrase affichée quand il n'y a rien à faire
  const rows = [
    { key: 'stations', title: 'Stations', tab: 'stations', action: 'Voir les stations', got: S.validees, need: S.jouees, unit: 'validées',
      ok: S.jouees && S.validees === S.jouees ? 'Toutes les stations sont validées.' : 'Aucun retard de rédaction.' },
    { key: 'candidats', title: 'Candidats et convocations', tab: 'candidats', action: 'Voir les candidats', got: C.places_occupees, need: C.places, unit: 'places occupées',
      ok: `${pl(C.inscrits, 'inscrit', 'inscrits')}${C.attente ? `, ${C.attente} en liste d'attente` : ''}. ${C.places_occupees ? `${C.confirmes} sur ${C.places_occupees} ont confirmé leur venue.` : 'Importe les inscrits depuis la billetterie.'}` },
    { key: 'equipe', title: 'Équipe du jour J', tab: 'benevoles', action: 'Voir les bénévoles', got: staffGot, need: staffNeed, unit: 'postes pourvus',
      ok: staffNeed ? 'Toutes les salles ont leurs évaluateurs, avec accueil, chrono et réserve.' : 'Ajoute les jours dans l\'onglet Planning pour préparer l\'équipe.' },
    { key: 'materiel', title: 'Matériel et impressions', tab: 'materiel', action: 'Voir le matériel', got: M.impressions, need: M.impressions_total, unit: 'impressions cochées',
      ok: `Salles prêtes : ${M.salles_pretes} sur ${M.salles}.` },
  ];
  if (D.phase === 'pendant') rows.unshift({ key: 'jour', title: 'Aujourd\'hui', tab: 'direct', action: 'Suivre en direct', got: C.presents_aujourdhui, need: C.attendus_aujourdhui, unit: 'présents',
    ok: `${pl(D.grilles, 'grille saisie', 'grilles saisies')} depuis le début de la session.` });
  // une fois la session passée, ce qui reste à faire vient en premier
  if (D.phase === 'apres' || todoOf('apres').length) rows[D.phase === 'apres' ? 'unshift' : 'push']({ key: 'apres', title: 'Après la session', tab: 'resultats', action: 'Voir les résultats', got: D.grilles, need: null, unit: D.grilles > 1 ? 'grilles saisies' : 'grille saisie',
    ok: 'Résultats, réclamations, puis sauvegarde et anonymisation.' });

  const state = (list) => (list.some((t) => t.level === 'urgent') ? 'urgent' : list.length ? 'todo' : 'done');
  const PILL = { urgent: '<span class="pill ko">Urgent</span>', todo: '<span class="pill warn">À faire</span>', done: '<span class="pill ok">En ordre</span>', idle: '' };
  const nTodo = D.todo.length; const nUrgent = D.todo.filter((t) => t.level === 'urgent').length;

  box.innerHTML = `
    <div class="db-head"><div class="db-when ${D.phase}">${esc(when)}</div>
      <p class="muted" style="margin:0">${D.first ? `${esc(longDate(D.first))}${D.last && D.last !== D.first ? ` au ${esc(longDate(D.last))}` : ''}` : 'Ajoute les jours dans l\'onglet Planning.'}</p>
      <span class="spacer"></span>
      <span class="small muted">${nTodo ? `${pl(nTodo, 'point', 'points')} à traiter${nUrgent ? `, dont ${pl(nUrgent, 'urgent', 'urgents')}` : ''}` : 'Tout est en ordre pour l\'instant'}</span></div>

    ${general.map((t) => `<p class="alert ${t.level === 'urgent' ? 'error' : 'warn'}"><a href="${go(exam, t.tab)}">${esc(t.text)}</a></p>`).join('')}

    <ul class="ov-steps db-rows">${rows.map((r) => { const list = todoOf(r.key);
      // « En ordre » seulement quand le chantier est vraiment complet ; sinon rien à signaler, sans étiquette
      const st = list.length ? state(list) : (r.need && r.got >= r.need ? 'done' : 'idle');
      return `<li class="ov-step ${st}">
        <div class="db-fig"><b>${r.got}${r.need === null ? '' : `<small> / ${r.need}</small>`}</b><span>${esc(r.unit)}</span>${r.need === null ? '' : bar(r.got, r.need)}</div>
        <div class="ov-what"><div class="row" style="gap:8px"><strong>${esc(r.title)}</strong>${PILL[st]}</div>
          ${list.length ? `<ul class="db-list">${list.map((t) => `<li class="${t.level}"><a href="${go(exam, t.tab)}">${esc(t.text)}</a></li>`).join('')}</ul>`
            : `<p class="small muted">${esc(r.ok)}</p>`}</div>
        <a class="btn" href="${go(exam, r.tab)}">${r.action}</a></li>`; }).join('')}</ul>

    ${D.benevoles.length ? `<details class="guide"><summary><span><strong>Équipe de chaque demi-journée</strong><span class="small muted">Salles, réserve, chrono et accueil, demi-journée par demi-journée</span></span></summary>
    <div class="fold"><div class="table-wrap"><table><thead><tr><th>Demi-journée</th><th>Salles</th><th>PS / PSS de réserve</th><th>Chrono</th><th>Accueil et logistique</th><th class="num">Disponibles</th></tr></thead><tbody>
      ${D.benevoles.map((b) => `<tr><td><strong>${esc(b.label)}</strong></td>
        <td><div class="row" style="gap:8px;flex-wrap:nowrap">${bar(b.got, b.need)}<span class="small">${b.got} / ${b.need}</span></div>${b.missing.length ? `<div class="small" style="color:#b9770e">À pourvoir : ${b.missing.map(esc).join(', ')}</div>` : ''}</td>
        <td>${!b.need_reserve ? '<span class="small muted">Pas de station avec PS</span>' : b.reserve ? `<span class="pill ok">${b.reserve} en réserve</span>` : '<span class="pill warn">Manquant</span>'}</td>
        <td>${b.chrono ? '<span class="pill ok">Oui</span>' : '<span class="pill warn">Personne</span>'}</td>
        <td>${b.accueil ? `<span class="pill ok">${b.accueil}</span>` : '<span class="pill warn">Personne</span>'}</td>
        <td class="num">${b.dispo}</td></tr>`).join('')}
    </tbody></table></div>
    <p class="small muted">Pour modifier : onglet <a href="${go(exam, 'benevoles')}">Bénévoles</a>, planning des salles.</p></div></details>` : ''}`;
}
