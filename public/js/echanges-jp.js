// Échanges de créneau d'une journée procédure : panneau des organisateurs (onglet Inscrits) et espace de l'inscrit
import { api, esc, toast, frDate, confirmBox } from './ui.js';

const hm = (t) => String(t || '').replace(':', ' h ');
const half = (s) => (s.convocation < '12:00' ? 'matin' : 'après-midi');
const name = (s) => `${frDate(s.day)}, ${half(s)}`;
const conv = (s) => `convocation à ${hm(s.convocation)}`;
const when = (d) => new Date(d).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const sql = (t) => `${String(t).replace(' ', 'T')}Z`;

// ---------- organisateurs ----------
export async function swapsPanel(root, jp, slots) {
  const E = await api(`/jp/${jp.id}/echanges`);
  if (E.missing_migration) {
    root.innerHTML = '<details class="panel"><summary style="cursor:pointer"><strong>Échanges entre inscrits</strong></summary><p class="alert warn">Il reste à coller la migration 0019 dans la console D1 (voir État du système) avant de pouvoir ouvrir les échanges.</p></details>';
    return;
  }
  const label = (id) => { const s = slots.find((x) => x.id === id); return s ? `${frDate(s.day)}, ${hm(s.start_time)}` : 'créneau supprimé'; };
  const done = E.rows.filter((r) => r.status === 'done').length; const open = E.rows.length - done;
  root.innerHTML = `<details class="panel"><summary style="cursor:pointer"><strong>Échanges entre inscrits</strong>
      <span class="pill ${E.rules.open ? 'ok' : ''}" style="margin-left:8px">${E.rules.open ? (E.visible ? 'Ouverts' : 'Ouverts dès la publication') : 'Fermés'}</span>
      ${E.rows.length ? `<span class="small muted" style="margin-left:8px">${done} fait${done > 1 ? 's' : ''}, ${open} en attente</span>` : ''}</summary>
    <p class="small muted">Deux inscrits peuvent échanger leur créneau depuis leur espace, sans passer par vous. Chacun prend aussi le groupe de l'autre : les effectifs ne changent pas et les groupes restent valables. Les deux reçoivent leur nouvelle convocation par e-mail.</p>
    <label class="check"><input type="checkbox" id="e-open" ${E.rules.open ? 'checked' : ''}><span><strong>Les inscrits peuvent échanger leur créneau entre eux</strong><br><span class="small muted">Seulement une fois les créneaux publiés.</span></span></label>
    <div class="row" style="align-items:flex-end;gap:14px;margin-top:10px"><div style="max-width:260px"><label for="e-close" style="margin-top:0">Fermeture, en heures avant la convocation</label><input id="e-close" type="number" min="0" value="${E.rules.close_hours}"></div>
      <button class="small" id="e-save">Enregistrer</button></div>
    <p class="small"><a href="#/admin/jp/${jp.id}/demandes">Suivre toutes les demandes</a></p>
    ${E.rows.length ? `<div class="table-wrap" style="margin-top:14px"><table class="small"><thead><tr><th>Date</th><th>Demande de</th><th>Avec</th><th>Échange</th></tr></thead><tbody>
      ${E.rows.map((r) => `<tr><td>${esc(when(sql(r.done_at || r.created_at)))}</td><td>${esc(r.owner)}</td><td>${r.partner ? esc(r.partner) : '<span class="faint">en attente</span>'}</td>
        <td>${r.status === 'done' ? `${esc(label(r.from_slot))} contre ${esc(label(r.to_slot))}` : `Quitte ${esc(label(r.now_slot))}, cherche ${r.wanted.length ? r.wanted.map((id) => esc(label(id))).join(' ou ') : 'par code privé'}`}</td></tr>`).join('')}</tbody></table></div>` : ''}</details>`;
  root.querySelector('#e-save').addEventListener('click', async (ev) => {
    ev.target.disabled = true;
    try {
      const { rules } = await api(`/jp/${jp.id}/echanges`, { method: 'PUT', body: { open: root.querySelector('#e-open').checked, close_hours: root.querySelector('#e-close').value } });
      toast(rules.open ? 'Échanges ouverts' : 'Échanges fermés'); await swapsPanel(root, jp, slots); root.querySelector('details').open = true;
    } catch (e) { ev.target.disabled = false; toast(e.message, 'error'); }
  });
}

// ---------- espace de l'inscrit ----------
export async function swapSection(root, reload) {
  const S = await api('/me/journee/echanges');
  if (!S.enabled) return;
  const hist = S.done ? `<p class="small muted">Échange${S.done > 1 ? 's' : ''} déjà fait${S.done > 1 ? 's' : ''} : ${S.done}. Ton créneau actuel est celui affiché plus haut.</p>` : '';
  if (!S.open) { root.innerHTML = `<h2>Échanger mon créneau</h2><div class="panel"><p style="margin:0">${esc(S.why)}</p>${hist}</div>`; return; }
  const M = S.mine;
  const mine = M ? `<div class="panel"><h3 style="margin-top:0">Ta demande est en cours</h3>
      <p>${M.wanted.length ? `Tu cherches : ${M.wanted.map((s) => `<strong>${esc(name(s))}</strong>`).join(' ou ')}. Les inscrits de ${M.wanted.length > 1 ? 'ces créneaux' : 'ce créneau'} la voient sans ton nom. Dès que l'un d'eux accepte, l'échange est fait et tu reçois un e-mail.`
    : 'Ta demande est privée : elle ne sert qu\'avec le code ci-dessous. Dès que ton ami l\'accepte, l\'échange est fait.'}</p>
      <p class="small">Tu t'es arrangé avec quelqu'un ? Donne-lui ce code : <span class="code big-code">${esc(M.code)}</span></p>
      <p class="small muted">Tant que personne n'a accepté, tu gardes ton créneau actuel.</p>
      <button class="small quiet" id="x-cancel">Retirer ma demande</button></div>`
    : `<details class="panel"><summary style="cursor:pointer"><strong>Demander un autre créneau</strong></summary>
      <p class="small muted">Coche tous les créneaux où tu peux vraiment venir : le premier qui accepte fait l'échange, sans autre confirmation de ta part. Ton nom n'est pas montré.</p>
      <div class="swap-opts">${S.options.map((s) => `<label class="check"><input type="checkbox" value="${s.id}"><span><strong>${esc(name(s))}</strong><br><span class="small muted">${conv(s)}</span></span></label>`).join('')}</div>
      <div class="row" style="margin-top:12px"><button class="primary" id="x-post">Publier ma demande</button><button class="small quiet" id="x-private">Créer seulement un code pour un ami</button></div></details>`;
  root.innerHTML = `<h2>Échanger mon créneau</h2>
    ${S.duo ? '<p class="alert info">Tu es en binôme : si tu échanges ton créneau, le binôme est annulé.</p>' : ''}
    ${S.board.length ? `<h3>${S.board.length > 1 ? `${S.board.length} personnes cherchent` : 'Une personne cherche'} ton créneau</h3>
      <div class="swap-board">${S.board.map((o) => `<div class="swap-card match" style="grid-template-columns:1fr auto"><div><div class="small muted">Tu aurais à la place</div><strong>${esc(name(o.from))}</strong><div class="small muted">${conv(o.from)}</div></div>
        <div class="acts"><button class="primary small" data-accept="${esc(o.code)}" data-slot="${esc(`${name(o.from)}, ${conv(o.from)}`)}">Accepter l'échange</button></div></div>`).join('')}</div>` : ''}
    ${mine}
    <details class="panel"><summary style="cursor:pointer"><strong>J'ai reçu un code d'échange</strong></summary>
      <form id="x-form" class="row" style="margin-top:10px"><input id="x-code" class="code-input" maxlength="8" placeholder="K7XP2Q" style="max-width:180px" aria-label="Code d'échange" autocomplete="off"><button class="small">Voir le créneau</button></form><div id="x-out"></div></details>
    <p class="small muted">Échanges possibles jusqu'au ${esc(when(S.until))} pour ton créneau, et au plus tard ${S.close_hours} h avant la première des deux convocations. Tu prends aussi le groupe de l'autre personne.</p>${hist}`;
  const $ = (s) => root.querySelector(s);
  const act = async (fn, msg) => { try { await fn(); toast(msg); reload(); } catch (e) { toast(e.message, 'error'); } };
  const accept = (b) => b.addEventListener('click', () => {
    if (!confirmBox(`Échanger ton créneau ? Tu passes tout de suite au ${b.dataset.slot}, et tu perds ton créneau actuel.${S.duo ? ' Ton binôme sera annulé.' : ''}`)) return;
    b.disabled = true;
    act(() => api('/me/journee/echanges/accept', { method: 'POST', body: { code: b.dataset.accept } }), 'Échange fait').finally(() => { b.disabled = false; });
  });
  root.querySelectorAll('[data-accept]').forEach(accept);
  const post = (wanted, msg) => act(() => api('/me/journee/echanges', { method: 'POST', body: { wanted } }), msg);
  $('#x-post')?.addEventListener('click', () => {
    const wanted = [...root.querySelectorAll('.swap-opts input:checked')].map((i) => Number(i.value));
    if (!wanted.length) { toast('Coche au moins un créneau', 'error'); return; }
    post(wanted, 'Demande publiée');
  });
  $('#x-private')?.addEventListener('click', () => post([], 'Code créé'));
  $('#x-cancel')?.addEventListener('click', () => act(() => api('/me/journee/echanges', { method: 'DELETE' }), 'Demande retirée'));
  $('#x-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = $('#x-code').value.trim(); if (!code) return;
    try {
      const s = await api(`/me/journee/echanges/${encodeURIComponent(code)}`);
      $('#x-out').innerHTML = `<p>Ce code te propose <strong>${esc(name(s))}</strong> (${conv(s)}), à la place de ton créneau actuel.</p><button class="primary small" data-accept="${esc(code)}" data-slot="${esc(`${name(s)}, ${conv(s)}`)}">Accepter l'échange</button>`;
      accept($('#x-out [data-accept]'));
    } catch (err) { $('#x-out').innerHTML = `<p class="alert warn">${esc(err.message)}</p>`; }
  });
}
