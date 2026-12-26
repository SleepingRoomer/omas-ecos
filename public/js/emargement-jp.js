// Émargement d'une journée procédure : page ouverte par le QR code d'une convocation, et liste par créneau
import { api, esc, toast, longDate, setTitle, confirmBox } from './ui.js';
import { parisToday } from './jp-shared.js';
import { state as appState } from './app.js';

const hm = (t) => String(t || '').replace(':', ' h ');
const isDesk = () => appState.me?.kind === 'accueil_jp';

export async function jpScanView(app, token) {
  setTitle('Émargement');
  try {
    const R = await api(`/checkin-jp/${encodeURIComponent(token)}`, { method: 'POST' });
    const p = R.participant; const ok = p.status !== 'annule';
    app.innerHTML = `<div class="narrow scan ${ok ? (R.already ? 'again' : 'ok') : 'ko'}">
      <div class="scan-mark">${ok ? (R.already ? '↺' : '✓') : '✗'}</div>
      ${ok && p.group ? `<div class="cand-no big">Groupe ${p.group}</div>` : ''}
      <h1>${esc(p.first_name)} ${esc(p.last_name)}</h1>
      <p class="lede">${ok ? (R.already ? 'Déjà émargé tout à l\'heure.' : 'Présence enregistrée.') : 'Inscription annulée.'}</p>
      ${ok ? `<p>${R.slot ? `${esc(longDate(R.slot.day))}, convocation à ${hm(R.slot.convocation)}` : 'Sans créneau'}.</p>` : ''}
      ${ok && R.wrong_day ? '<p class="alert warn">Attention : cette personne n\'est pas convoquée aujourd\'hui.</p>' : ''}
      <p class="small muted">${esc(R.jp.name)}. Scanne le QR code suivant avec l'appareil photo.</p>
      <a class="btn" href="${isDesk() ? '#/emargement' : `#/admin/jp/${R.jp.id}/emargement`}">Liste d'émargement</a></div>`;
  } catch (e) {
    app.innerHTML = `<div class="narrow scan ko"><div class="scan-mark">✗</div><h1>QR code non reconnu</h1><p>${esc(e.message)}</p></div>`;
  }
}

const view = { day: null, q: '' };
export async function jpEmargementTab(box, jpId) {
  const D = await api(`/jp/${jpId}/emargement`);
  if (D.missing_migration) { box.innerHTML = '<p class="alert warn">Il reste à coller la migration 0021 dans la console D1 (voir État du système) avant de pouvoir émarger.</p>'; return; }
  const days = [...new Set(D.slots.map((s) => s.day))];
  if (!days.length) { box.innerHTML = '<p class="muted">Aucun créneau pour l\'instant.</p>'; return; }
  const today = parisToday();
  if (!days.includes(view.day)) view.day = days.includes(today) ? today : days[0];
  const draw = () => {
    const slots = D.slots.filter((s) => s.day === view.day);
    const of = (s) => D.people.filter((p) => p.slot_id === s.id);
    const all = slots.flatMap(of); const q = view.q.trim().toLowerCase();
    box.innerHTML = `
      <div class="row" style="margin-bottom:8px">
        <select id="em-day" style="max-width:240px" aria-label="Jour">${days.map((d) => `<option value="${d}" ${d === view.day ? 'selected' : ''}>${esc(longDate(d))}</option>`).join('')}</select>
        <input id="em-q" placeholder="Nom ou prénom" value="${esc(view.q)}" style="max-width:240px" aria-label="Chercher">
        <span class="spacer"></span><button class="small" id="em-reload">Actualiser</button></div>
      <p class="alert info small">Le plus rapide : sur un téléphone connecté à l'accueil, scanne le QR code de la convocation avec l'appareil photo. La présence s'enregistre toute seule. Cette liste sert pour ceux qui n'ont pas leur QR code.</p>
      ${isDesk() ? '' : `<div class="panel row between" style="margin:10px 0"><div><strong>Code des bénévoles (accueil et rotation)</strong>
        <div class="small muted">À donner aux bénévoles de l'accueil et de la rotation : avec l'onglet « Accueil » de la page de connexion, ils émargent et voient la rotation et la liste de chaque groupe, sans accès au reste. Valable la veille et pendant les jours de la journée.</div></div>
        <div class="row">${D.code ? `<span class="code big-code">${esc(D.code)}</span><button class="small quiet" id="em-copy">Copier le lien</button>` : ''}<button class="small" id="em-gen">${D.code ? 'Nouveau code' : 'Créer le code'}</button></div></div>`}
      <div class="facts"><div><div class="v">${all.filter((p) => p.checked_in_at).length}<span class="faint"> / ${all.length}</span></div><div class="l">présents</div></div></div>
      ${slots.map((s) => {
        const list = of(s); const shown = list.filter((p) => !q || `${p.first_name} ${p.last_name} ${p.first_name}`.toLowerCase().includes(q));
        if (!shown.length) return '';
        return `<h3>Convocation à ${hm(s.convocation)} <span class="small muted">${list.filter((p) => p.checked_in_at).length} / ${list.length} présents</span></h3>
          <div class="acc-list">${shown.map((p) => `<button class="acc ${p.checked_in_at ? 'here' : ''}" data-id="${p.id}"><span class="cand-no">${p.group_no ? `G${p.group_no}` : ''}</span><span>${esc(p.last_name)} ${esc(p.first_name)}</span>
            <span class="acc-st">${p.checked_in_at ? '✓ présent' : ''}</span></button>`).join('')}</div>`;
      }).join('') || '<p class="muted">Personne à afficher.</p>'}`;
    const $ = (x) => box.querySelector(x);
    $('#em-day').addEventListener('change', (e) => { view.day = e.target.value; draw(); });
    $('#em-q').addEventListener('input', (e) => { view.q = e.target.value; const at = e.target.selectionStart; draw(); const i = $('#em-q'); i.focus(); i.setSelectionRange(at, at); });
    $('#em-reload').addEventListener('click', () => jpEmargementTab(box, jpId));
    $('#em-gen')?.addEventListener('click', async () => {
      if (D.code && !confirmBox('Créer un nouveau code ? L\'ancien ne marchera plus et les bénévoles devront se reconnecter.')) return;
      try { D.code = (await api(`/jp/${jpId}/accueil-code`, { method: 'POST' })).code; draw(); toast('Code des bénévoles prêt'); } catch (e) { toast(e.message, 'error'); }
    });
    $('#em-copy')?.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(`${location.origin}/#/?role=accueil&code=${D.code}`); toast('Lien copié'); } catch { toast('Copie impossible : note le code affiché.', 'error'); }
    });
    box.querySelectorAll('.acc').forEach((b) => b.addEventListener('click', async () => {
      const p = D.people.find((x) => String(x.id) === b.dataset.id); const present = !p.checked_in_at;
      if (!present && !confirmBox(`Annuler la présence de ${p.first_name} ${p.last_name} ?`)) return;
      b.disabled = true;
      try { await api(`/participants/${p.id}/presence`, { method: 'POST', body: { present } }); p.checked_in_at = present ? new Date().toISOString() : null; draw(); }
      catch (e) { b.disabled = false; toast(e.message, 'error'); }
    }));
  };
  draw();
}

export async function jpAccueilSpace(app) {
  setTitle('Émargement');
  app.innerHTML = '<h1>Émargement</h1><p class="muted" id="em-name" style="margin:6px 0 14px"></p><div id="tab"></div>';
  const id = appState.me.subject_id;
  api(`/jp/${id}/emargement`).then((D) => { app.querySelector('#em-name').textContent = D.jp.name; }).catch(() => {});
  return jpEmargementTab(app.querySelector('#tab'), id);
}
