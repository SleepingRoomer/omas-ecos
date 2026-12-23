// Suivi des échanges et des binômes d'une journée procédure (organisateurs) : compteurs, créneaux demandés, historique, export
import { api, esc, frDate, downloadCsv } from './ui.js';
import { swapMatches } from './jp-shared.js';

const hm = (t) => String(t || '').replace(':', ' h ');
const when = (t) => (t ? new Date(`${String(t).replace(' ', 'T')}Z`).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const KIND = { swap: 'Échange', duo: 'Binôme' };
const STATE = { open: ['En attente', 'warn'], done: ['Fait', 'ok'], cancelled: ['Retirée', ''], broken: ['Annulé', ''], expired: ['Sans réponse', ''], gone: ['Inscription annulée', ''] };
const WHY = {
  remplacee: 'remplacée par une nouvelle demande', retiree: 'retirée par l\'inscrit', autre_echange: 'fermée par un autre échange', attribution: 'fermée par une nouvelle attribution des créneaux',
  autre_binome: 'fermée par un autre binôme', annule: 'annulé par l\'un des deux', creneaux_differents: 'ils n\'ont plus le même créneau', inscription_annulee: 'l\'un des deux n\'est plus inscrit',
};
const view = { jp: null, kind: '', state: '', q: '' };
WHY.organisateurs = 'fermée : créneau changé par les organisateurs';

export async function requestsTab(box, jp) {
  const D = await api(`/jp/${jp.id}/demandes`);
  if (view.jp !== jp.id) Object.assign(view, { jp: jp.id, kind: '', state: '', q: '' });
  if (D.missing.swaps && D.missing.duos) { box.innerHTML = '<p class="alert warn">Il reste à coller les migrations 0019 et 0020 dans la console D1 (voir État du système).</p>'; return; }
  const slot = (id) => { const s = D.slots.find((x) => x.id === id); return s ? `${frDate(s.day)}, ${hm(s.convocation)}` : 'créneau supprimé'; };
  const what = (r) => {
    if (r.kind === 'duo') return r.state === 'done' ? `${slot(r.slot_id)}${r.group ? `, groupe ${r.group}` : ''}` : r.state === 'open' ? `Code donné, pas encore accepté (${slot(r.slot_id)})` : '';
    if (r.state === 'done') return `${slot(r.from_slot)} contre ${slot(r.to_slot)}`;
    const seeks = r.wanted.length ? `cherche ${r.wanted.map(slot).join(' ou ')}` : 'par code privé, donné à un ami';
    return r.state === 'open' ? `Quitte ${slot(r.slot_id)}, ${seeks}` : seeks.charAt(0).toUpperCase() + seeks.slice(1);
  };
  const end = (r) => (r.state === 'done' ? when(r.done_at) : [when(r.ended_at), WHY[r.why] && `${WHY[r.why]}${r.by && ['annule', 'creneaux_differents'].includes(r.why) ? ` (${r.by})` : ''}`].filter(Boolean).join(', '));
  const C = D.counts; const pairs = swapMatches(D.rows);
  const fact = (v, l) => `<div><div class="v">${v}</div><div class="l">${l}</div></div>`;
  const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const shown = () => D.rows.filter((r) => (!view.kind || r.kind === view.kind) && (!view.state || (view.state === 'ended' ? !['open', 'done'].includes(r.state) : r.state === view.state))
    && (!view.q || plain(`${r.owner} ${r.partner || ''}`).includes(plain(view.q.trim()))));
  const body = () => { const l = shown(); return l.length ? `<div class="table-wrap"><table class="small"><thead><tr><th>Demande du</th><th>Type</th><th>Inscrits</th><th>Détail</th><th>État</th><th>Fait ou fermé le</th></tr></thead><tbody>
    ${l.map((r) => `<tr><td style="white-space:nowrap">${esc(when(r.created_at))}</td><td>${KIND[r.kind]}</td><td><strong>${esc(r.owner)}</strong>${r.partner ? ` et <strong>${esc(r.partner)}</strong>` : ''}</td>
      <td>${esc(what(r))}</td><td><span class="pill ${STATE[r.state][1]}">${STATE[r.state][0]}</span></td><td>${esc(end(r))}</td></tr>`).join('')}</tbody></table></div>` : `<p class="muted">${D.rows.length ? 'Aucune demande ne correspond.' : 'Aucune demande pour l\'instant.'}</p>`; };
  const opt = (v, l, cur) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`;
  box.innerHTML = `
    <div class="row between"><p class="muted" style="margin:0">Échanges ${D.open.swaps ? '<span class="pill ok">ouverts</span>' : '<span class="pill">fermés</span>'} Binômes ${D.open.duos ? '<span class="pill ok">ouverts</span>' : '<span class="pill">fermés</span>'}
        <a class="small" href="#/admin/jp/${jp.id}/inscrits" style="margin-left:8px">Réglages</a></p>
      <div class="row"><button class="small" id="q-reload">Actualiser</button><button class="small" id="q-csv" ${D.rows.length ? '' : 'disabled'}>Exporter (CSV)</button></div></div>
    ${D.missing.log ? '<p class="alert warn">Il reste à coller la migration 0022 dans la console D1 : en attendant, la date et la raison des retraits ne sont pas enregistrées.</p>' : ''}
    <div class="facts">${fact(C.swap.done, C.swap.done > 1 ? 'échanges faits' : 'échange fait')}${fact(C.swap.open, 'échanges en attente')}${fact(C.duo.done, C.duo.done > 1 ? 'binômes formés' : 'binôme formé')}${fact(C.duo.open, 'codes de binôme en attente')}${fact(C.swap.ended + C.duo.ended, 'retirés ou annulés')}</div>
    ${pairs.length ? `<div class="alert info"><strong>${pairs.length > 1 ? 'Des demandes se correspondent' : 'Deux demandes se correspondent'}</strong> : chacun cherche le créneau de l'autre. Il suffit que l'un des deux accepte dans son espace.${pairs.length > 1 ? ' Une même personne peut apparaître plusieurs fois, mais ne fera qu\'un échange à la fois.' : ''}
      <ul style="margin:6px 0 0">${pairs.slice(0, 10).map(([a, b]) => `<li>${esc(a.owner)} (${esc(slot(a.slot_id))}) et ${esc(b.owner)} (${esc(slot(b.slot_id))})</li>`).join('')}</ul>${pairs.length > 10 ? `<p class="small" style="margin:6px 0 0">Et ${pairs.length - 10} de plus.</p>` : ''}</div>` : ''}
    ${D.demand.some((d) => d.leaving || d.wanting) ? `<h3>Créneaux demandés</h3><p class="small muted">Demandes d'échange en attente, hors codes privés.</p><div class="table-wrap"><table class="small"><thead><tr><th>Créneau (convocation)</th><th class="num">Veulent le quitter</th><th class="num">Veulent y venir</th></tr></thead><tbody>
      ${D.demand.map((d) => `<tr><td>${esc(slot(d.slot_id))}</td><td class="num">${d.leaving}</td><td class="num">${d.wanting}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <h3>Toutes les demandes</h3>
    <div class="row" style="margin-bottom:10px"><input id="q-q" placeholder="Nom d'un inscrit" value="${esc(view.q)}" style="max-width:220px" aria-label="Chercher un inscrit">
      <select id="q-kind" style="width:auto" aria-label="Type">${opt('', 'Échanges et binômes', view.kind)}${opt('swap', 'Échanges', view.kind)}${opt('duo', 'Binômes', view.kind)}</select>
      <select id="q-state" style="width:auto" aria-label="État">${opt('', 'Tous les états', view.state)}${opt('open', 'En attente', view.state)}${opt('done', 'Faits', view.state)}${opt('ended', 'Retirés, annulés ou sans réponse', view.state)}</select></div>
    <div id="q-list">${body()}</div>`;
  const $ = (x) => box.querySelector(x);
  const redraw = () => { $('#q-list').innerHTML = body(); };
  $('#q-q').addEventListener('input', (e) => { view.q = e.target.value; redraw(); });
  $('#q-kind').addEventListener('change', (e) => { view.kind = e.target.value; redraw(); });
  $('#q-state').addEventListener('change', (e) => { view.state = e.target.value; redraw(); });
  $('#q-reload').addEventListener('click', () => requestsTab(box, jp));
  $('#q-csv').addEventListener('click', () => downloadCsv('echanges-et-binomes.csv', [['Demande du', 'Type', 'Inscrit', 'Avec', 'Détail', 'État', 'Fait ou fermé le'],
    ...shown().map((r) => [when(r.created_at), KIND[r.kind], r.owner, r.partner || '', what(r), STATE[r.state][0], end(r)])]));
}
