// Fiches procédures dans l'espace membre
import { api, esc, setTitle } from './ui.js';

// Quelle fiche relire après une station : d'après le titre, la situation de départ et la discipline
const KEYS = [
  ['otoscopie', /otoscop|otite|tympan|oreille|otalgie/i],
  ['toucher-rectal', /toucher rectal|prostat|\bTR\b/i],
  ['arret-cardiorespiratoire', /arr[êe]t cardio|\bACR\b|massage cardiaque|\bRCP\b|réanimation cardio|défibrill/i],
  ['palpation-mammaire', /mammaire|\bsein|nodule du sein/i],
  ['injection-intramusculaire', /intramusculaire|injection|\bIM\b|adrénaline|anaphyla|ceftriaxone|purpura|vaccin/i],
  ['suture', /sutur|plaie/i],
  ['gants-steriles', /gants? st[ée]riles?|asepsie|friction|hydroalcoolique/i],
  ['palpation-testiculaire', /testicul|scrot|bourse|varicoc|orchi/i],
];
export function fichesFor(s) {
  const text = `${s.title || ''} ${s.sdd || ''} ${s.discipline || ''}`;
  const out = KEYS.filter(([, re]) => re.test(text)).map(([id]) => id);
  if (s.domain === 'Procédure' && !out.length) out.push('les-reflexes-communs');
  return out;
}

let cache = null;
export async function fichesIndex() { return (cache ||= await api('/fiches')); }

const stationCards = (list) => `<div class="fiche-grid">${list.map((s) => `<a class="fiche-card" href="#/fiches/stations/${s.id}"><span><strong>${esc(s.title)}</strong><span class="small muted">${esc(s.sub)}</span></span></a>`).join('')}</div>`;

const docCards = (list) => `<div class="fiche-grid">${list.map((d) => `<a class="fiche-card" href="/api/fiches/documents/${d.id}" target="_blank" rel="noopener"><span><strong>${esc(d.title)}</strong><span class="small muted">${esc(d.sub)}</span></span></a>`).join('')}</div>`;

// Le mannequin sur le site de son fabricant
const mannequinCards = (list) => `<div class="fiche-grid">${list.map((m) => `<a class="fiche-card" href="${esc(m.url)}" target="_blank" rel="noopener noreferrer"><span><strong>${esc(m.title)}</strong><span class="small muted">${esc(m.sub)}</span></span></a>`).join('')}</div>`;

export async function fichesView(app) {
  const F = await fichesIndex();
  setTitle('Fiches procédures');
  app.innerHTML = `<div class="narrow wide">
    <h1>Fiches procédures <span class="faint">ECOS 2026</span></h1>
    <p class="lede">${esc(F.meta.lead)}</p>
    <div class="fiche-grid">${F.fiches.map((f) => `<a class="fiche-card" href="#/fiches/${f.id}"><span class="n">${esc(f.num)}</span>
      <span><strong>${esc(f.title)}</strong><span class="small muted">${esc(f.sub || f.kick)}</span></span></a>`).join('')}</div>
    ${F.stations?.length ? `<h2>Stations pour s'entraîner</h2>
      <p class="muted">Un énoncé et sa grille de correction. À faire à deux : l'un passe la station, l'autre coche la grille.</p>${stationCards(F.stations)}` : ''}
    ${F.documents?.length ? `<h2>Documents</h2>${docCards(F.documents)}` : ''}
    ${F.mannequins?.length ? `<h2>Les mannequins</h2>
      <p class="muted">Le catalogue des anomalies de chaque mannequin, sur le site du fabricant.</p>${mannequinCards(F.mannequins)}` : ''}
    <div class="alert info" style="margin-top:18px"><strong>À savoir avant de réviser</strong><br>${F.meta.note}</div>
    <p class="small muted">${esc(F.meta.credits)}</p></div>`;
}

export async function ficheView(app, id) {
  const [F, f] = await Promise.all([fichesIndex(), api(`/fiches/${id}`)]);
  setTitle(f.title);
  const name = (x) => F.fiches.find((y) => y.id === x)?.title || '';
  app.innerHTML = `<div class="narrow wide fiche-page">
    <div class="row between no-print"><a class="back" href="#/fiches">Toutes les fiches</a><button class="small" data-print>Imprimer</button></div>
    <div class="fiche-head"><span class="n">${esc(f.num)}</span><div><div class="kick">${esc(f.kick)}</div><h1>${esc(f.title)}</h1></div></div>
    <div class="fiche-body">${f.html}</div>
    ${F.stations?.some((s) => s.fiche === id) ? `<div class="no-print"><h2>S'entraîner sur ce geste</h2>${stationCards(F.stations.filter((s) => s.fiche === id))}</div>` : ''}
    ${F.documents?.some((d) => d.fiche === id) ? `<div class="no-print">${docCards(F.documents.filter((d) => d.fiche === id))}</div>` : ''}
    ${F.mannequins?.some((m) => m.fiche === id) ? `<div class="no-print"><h2>Le mannequin</h2>${mannequinCards(F.mannequins.filter((m) => m.fiche === id))}</div>` : ''}
    <nav class="row between no-print fiche-nav">${f.prev ? `<a href="#/fiches/${f.prev}">← ${esc(name(f.prev))}</a>` : '<span></span>'}${f.next ? `<a href="#/fiches/${f.next}">${esc(name(f.next))} →</a>` : ''}</nav>
    <p class="small muted">${esc(F.meta.credits)}</p></div>`;
  // une image pas encore en ligne : on retire la figure plutôt que d'afficher un cadre vide
  app.querySelectorAll('.fiche-body img').forEach((img) => {
    const drop = () => { const fig = img.closest('figure'); (fig || img).remove(); };
    if (img.complete && !img.naturalWidth) drop(); else img.addEventListener('error', drop);
  });
}

// Une station : l'énoncé d'abord, la grille cachée jusqu'au clic. Rien n'est enregistré.
export async function stationView(app, id) {
  const s = await api(`/fiches/stations/${id}`);
  setTitle(`Station, ${s.title}`);
  const list = (l) => `<ul>${l.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
  app.innerHTML = `<div class="narrow">
    <div class="row between no-print"><a class="back" href="#/fiches">Toutes les fiches</a><a href="#/fiches/${s.fiche}">Voir la fiche du geste</a></div>
    <h1>${esc(s.title)}</h1><p class="lede">${esc(s.sub)}</p>
    <section class="panel"><h2 style="margin-top:0">Énoncé</h2><p>${esc(s.contexte)}</p>
      <p><strong>Vous devez :</strong></p>${list(s.devez)}<p><strong>Vous ne devez pas :</strong></p>${list(s.pas)}
      <p class="small muted" style="margin-bottom:0">${esc(s.note)}</p></section>
    ${s.images?.length ? `<details class="panel st-imgs"><summary><strong>Voir ce que montre l'otoscope</strong></summary>
      <div class="st-duo">${s.images.map((l, i) => `<figure><img src="/api/fiches/stations/${s.id}/images/${i}" alt="Vue à l'otoscope, ${esc(l.toLowerCase())}" loading="lazy"><figcaption>${esc(l)}</figcaption></figure>`).join('')}</div></details>` : ''}
    <button class="primary" data-grille aria-expanded="false">Afficher la grille de correction</button>
    <section class="panel" id="st-grille" hidden style="margin-top:14px"><div class="row between"><h2 style="margin:0">Grille de correction</h2><strong id="st-score" aria-live="polite"></strong></div>
      ${s.sdd ? `<p class="small muted">${esc(s.sdd)}</p>` : ''}
      <div class="st-items">${s.grille.map((g, i) => `<label><input type="checkbox"><span>${i + 1}. ${esc(g)}</span></label>`).join('')}</div></section></div>`;
  const box = app.querySelector('#st-grille'), btn = app.querySelector('[data-grille]');
  const score = () => { app.querySelector('#st-score').textContent = `${box.querySelectorAll('input:checked').length} / ${s.grille.length}`; };
  btn.addEventListener('click', () => { box.hidden = !box.hidden; btn.setAttribute('aria-expanded', String(!box.hidden)); btn.textContent = box.hidden ? 'Afficher la grille de correction' : 'Cacher la grille'; });
  box.addEventListener('change', score); score();
}
