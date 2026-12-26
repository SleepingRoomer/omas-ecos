// Rotation d'une journée procédure pour les bénévoles (code d'accueil) : tour en cours, tableau complet et liste de chaque groupe.
// Lecture seule. Les présences viennent de l'émargement ; ni e-mail ni téléphone.
import { api, esc, longDate, setTitle, atelierPlate } from './ui.js';
import { parisToday, parisTime, rotationNow } from './jp-shared.js';
import { state as appState } from './app.js';

const hm = (t) => String(t || '').replace(':', ' h ');
const view = { slot: null, q: '' };

export async function jpRotationSpace(app) {
  setTitle('Rotation');
  const id = appState.me.subject_id;
  const load = () => Promise.all([api(`/jp/${id}/rotation`), api(`/jp/${id}/emargement`)]);
  let [R, E] = await load();
  app.innerHTML = `<h1>Rotation</h1><p class="muted" style="margin:6px 0 14px">${esc(R.jp.name)}</p><div id="rot"></div>`;
  const box = app.querySelector('#rot');
  if (!R.slots.length || !R.ateliers.length) { box.innerHTML = '<p class="alert info">La rotation n\'est pas encore prête.</p>'; return; }

  const people = (s) => (E.people || []).filter((p) => p.slot_id === s.id);
  const slot = () => R.slots.find((s) => s.id === view.slot);
  if (!slot()) {
    // le créneau du moment : le premier d'aujourd'hui qui n'est pas fini, sinon le premier à venir
    const today = parisToday(); const t = parisTime();
    view.slot = (R.slots.find((s) => s.day > today || (s.day === today && t < s.end)) || R.slots[R.slots.length - 1]).id;
  }

  const place = (ai) => { const a = R.ateliers[ai]; return `${atelierPlate(a.code, a.emoji, 'sm')}<span>${esc(a.title || '')}${a.etage ? `<br><span class="small muted">${esc(a.etage)}</span>` : ''}</span>`; };
  const nowHtml = (s) => {
    if (s.day !== parisToday()) return `<p class="alert info">Ce créneau a lieu le ${esc(longDate(s.day))}. Le tour en cours s'affichera ici le jour même.</p>`;
    const N = rotationNow(s, parisTime());
    if (N.phase === 'fini') return '<p class="alert info">Ce créneau est terminé.</p>';
    const t = N.turn;
    const title = N.phase === 'tour' ? `Tour ${t.turn} sur ${s.turns.length}, jusqu'à ${hm(t.end)}`
      : N.phase === 'pause' ? `${N.pause.label} jusqu'à ${hm(N.pause.end)}, puis tour ${t.turn} à ${hm(t.start)}`
        : N.phase === 'avant' ? `Premier tour à ${hm(t.start)}` : `On change d'atelier : tour ${t.turn} à ${hm(t.start)}`;
    return `<section class="panel"><h2 style="margin-top:0">${esc(title)}</h2>
      <div class="rot-now">${s.groups.map((g, i) => `<div class="row"><strong>Groupe ${g}</strong>${place(t.by_group[i])}</div>`).join('')}</div>
      <p class="small muted" style="margin:10px 0 0">D'après les horaires prévus : un retard pris sur place n'est pas compté.</p></section>`;
  };
  const tableHtml = (s) => `<h2>Tous les tours</h2><div class="table-wrap"><table class="rot"><thead><tr><th>Horaire</th>${s.groups.map((g) => `<th class="num">Groupe ${g}</th>`).join('')}</tr></thead><tbody>
    ${s.turns.map((t) => `<tr><td class="num"><strong>${hm(t.start)}</strong><span class="faint"> à ${hm(t.end)}</span></td>${t.by_group.map((ai) => `<td class="num">${atelierPlate(R.ateliers[ai].code, R.ateliers[ai].emoji)}</td>`).join('')}</tr>
      ${s.pauses.filter((b) => b.after === t.turn).map((b) => `<tr class="g-break"><td class="num"><strong>${hm(b.start)}</strong> à ${hm(b.end)}</td><td colspan="${s.groups.length}">${esc(b.label)}, tous les groupes</td></tr>`).join('')}`).join('')}</tbody></table></div>
    <h2>Ateliers</h2><div class="rot-now">${R.ateliers.map((a, ai) => `<div class="row">${place(ai)}${s.team[ai].length ? `<span class="small muted">${s.team[ai].map(esc).join(', ')}</span>` : ''}</div>`).join('')}</div>`;
  const listsHtml = (s) => {
    const q = view.q.trim().toLowerCase(); const all = people(s);
    const block = (title, list) => {
      const shown = list.filter((p) => !q || `${p.first_name} ${p.last_name} ${p.first_name}`.toLowerCase().includes(q));
      if (q && !shown.length) return '';
      return `<div class="panel" style="margin:0"><strong>${title}</strong> <span class="small muted">${list.filter((p) => p.checked_in_at).length} / ${list.length} présents</span>
        <ul class="rot-list">${shown.map((p) => `<li>${esc(p.last_name)} ${esc(p.first_name)}${p.checked_in_at ? ' <span class="ok-mark" role="img" aria-label="présent">✓</span>' : ''}</li>`).join('') || '<li class="faint">vide</li>'}</ul></div>`;
    };
    const none = all.filter((p) => !p.group_no);
    return `${none.length ? block('Sans groupe', none) : ''}${s.groups.map((g) => block(`Groupe ${g}`, all.filter((p) => p.group_no === g))).join('')}` || '<p class="muted">Personne à ce nom dans ce créneau.</p>';
  };

  const $ = (x) => box.querySelector(x);
  const refresh = () => { $('#rot-now').innerHTML = nowHtml(slot()); $('#rot-lists').innerHTML = listsHtml(slot()); };
  const draw = () => {
    box.innerHTML = `<div class="row" style="margin-bottom:12px"><select id="rot-slot" style="max-width:340px" aria-label="Créneau">${R.slots.map((s) => `<option value="${s.id}" ${s.id === view.slot ? 'selected' : ''}>${esc(longDate(s.day))}, ${hm(s.start_time)} à ${hm(s.end)}</option>`).join('')}</select>
        <span class="spacer"></span><button class="small" id="rot-reload">Actualiser</button></div>
      <div id="rot-now"></div>
      <h2>Listes des groupes</h2>
      <input id="rot-q" placeholder="Nom ou prénom" value="${esc(view.q)}" style="max-width:240px;margin-bottom:10px" aria-label="Chercher">
      <div id="rot-lists" class="rot-groups"></div>
      ${tableHtml(slot())}`;
    refresh();
    $('#rot-slot').addEventListener('change', (e) => { view.slot = Number(e.target.value); draw(); });
    $('#rot-q').addEventListener('input', (e) => { view.q = e.target.value; $('#rot-lists').innerHTML = listsHtml(slot()); });
    $('#rot-reload').addEventListener('click', () => jpRotationSpace(app));
  };
  draw();
  // le tour affiché et les présences se remettent à jour chaque minute, tant que la page est ouverte
  const timer = setInterval(async () => {
    if (!box.isConnected) { clearInterval(timer); return; }
    if (document.visibilityState !== 'visible') return;
    try { E = await api(`/jp/${id}/emargement`); } catch { /* hors connexion : on garde la dernière liste */ }
    if (box.isConnected) refresh();
  }, 60000);
}
