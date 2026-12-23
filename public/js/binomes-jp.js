// Binômes d'une journée procédure (être dans le même groupe qu'un ami) : panneau des organisateurs et espace de l'inscrit
import { api, esc, toast, frDate, confirmBox } from './ui.js';

const hm = (t) => String(t || '').replace(':', ' h ');
const when = (d) => new Date(d).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const localInput = (iso) => { if (!iso) return ''; const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
export const duosOpen = (B) => !!B?.rules?.open && B.visible && !B.missing_migration && Date.now() < new Date(B.rules.until).getTime();

// ---------- organisateurs ----------
export async function duosPanel(root, jp, slots) {
  const B = await api(`/jp/${jp.id}/binomes`);
  if (B.missing_migration) {
    root.innerHTML = '<details class="panel"><summary style="cursor:pointer"><strong>Binômes entre amis</strong></summary><p class="alert warn">Il reste à coller la migration 0020 dans la console D1 (voir État du système) avant de pouvoir ouvrir les binômes.</p></details>';
    return;
  }
  const past = B.rules.open && Date.now() >= new Date(B.rules.until).getTime();
  const label = (id) => { const s = slots.find((x) => x.id === id); return s ? `${frDate(s.day)}, ${hm(s.start_time)}` : ''; };
  const n = B.rows.length;
  root.innerHTML = `<details class="panel"><summary style="cursor:pointer"><strong>Binômes entre amis</strong>
      <span class="pill ${B.rules.open && !past ? 'ok' : ''}" style="margin-left:8px">${!B.rules.open ? 'Fermés' : past ? 'Date limite passée' : B.visible ? 'Ouverts' : 'Ouverts dès la publication'}</span>
      ${n || B.pending ? `<span class="small muted" style="margin-left:8px">${n} binôme${n > 1 ? 's' : ''}, ${B.pending} code${B.pending > 1 ? 's' : ''} en attente</span>` : ''}</summary>
    <p class="small muted">Deux inscrits du même créneau peuvent demander à être dans le même groupe : l'un donne son code, l'autre l'accepte. Forme les groupes après la date limite, les binômes y sont placés ensemble. Si l'un des deux change de créneau, le binôme est annulé.</p>
    <label class="check"><input type="checkbox" id="b-open" ${B.rules.open ? 'checked' : ''}><span><strong>Les inscrits peuvent former un binôme</strong><br><span class="small muted">Seulement une fois les créneaux publiés, et tant que les groupes ne sont pas formés.</span></span></label>
    <div class="row" style="align-items:flex-end;gap:14px;margin-top:10px"><div><label for="b-until" style="margin-top:0">Jusqu'au</label><input id="b-until" type="datetime-local" value="${esc(localInput(B.rules.until))}"></div>
      <button class="small" id="b-save">Enregistrer</button></div>
    <p class="small"><a href="#/admin/jp/${jp.id}/demandes">Suivre toutes les demandes</a></p>
    ${n ? `<div class="table-wrap" style="margin-top:14px"><table class="small"><thead><tr><th>Binôme</th><th>Créneau</th><th class="num">Groupe</th></tr></thead><tbody>
      ${B.rows.map((r) => `<tr><td>${esc(r.a)} et ${esc(r.b)}</td><td>${esc(label(r.slot_id))}</td><td class="num">${r.group || '<span class="faint">à former</span>'}</td></tr>`).join('')}</tbody></table></div>` : ''}</details>`;
  root.querySelector('#b-save').addEventListener('click', async (ev) => {
    const until = root.querySelector('#b-until').value;
    ev.target.disabled = true;
    try {
      const { rules } = await api(`/jp/${jp.id}/binomes`, { method: 'PUT', body: { open: root.querySelector('#b-open').checked, until: until ? new Date(until).toISOString() : '' } });
      toast(rules.open ? 'Binômes ouverts' : 'Binômes fermés'); await duosPanel(root, jp, slots); root.querySelector('details').open = true;
    } catch (e) { ev.target.disabled = false; toast(e.message, 'error'); }
  });
}

// ---------- espace de l'inscrit ----------
export async function duoSection(root, reload) {
  const D = await api('/me/journee/binome');
  if (!D.enabled || (!D.open && !D.mate)) return; // rien à proposer, rien à montrer
  const act = async (fn, msg) => { try { await fn(); toast(msg); reload(); } catch (e) { toast(e.message, 'error'); } };
  const drop = (msg, ask) => root.querySelector('#d-drop')?.addEventListener('click', () => { if (!ask || confirmBox(ask)) act(() => api('/me/journee/binome', { method: 'DELETE' }), msg); });
  if (D.mate) {
    root.innerHTML = `<h2>Ton binôme</h2><div class="panel"><p style="margin-top:0">Tu es en binôme avec <strong>${esc(D.mate.name)}</strong>${D.mate.together ? ' : vous êtes dans le même groupe.' : D.open ? '. Vous serez placés dans le même groupe.' : '.'}</p>
      ${D.open ? '<p class="small muted">Si l\'un de vous change de créneau, le binôme est annulé.</p><button class="small quiet" id="d-drop">Annuler le binôme</button>' : ''}</div>`;
    drop('Binôme annulé', 'Annuler ton binôme ? L\'autre personne sera prévenue.');
    return;
  }
  root.innerHTML = `<h2>Être dans le même groupe qu'un ami</h2>
    ${D.broken ? '<p class="alert warn">Ton binôme précédent a été annulé : vous n\'avez plus le même créneau, ou l\'un de vous l\'a retiré.</p>' : ''}
    <div class="panel"><p style="margin-top:0">Vous devez avoir le même créneau. L'un de vous crée un code, l'autre l'entre ici, <strong>avant le ${esc(when(D.until))}</strong>. Deux personnes au maximum.</p>
      ${D.code ? `<p>Donne ce code à ton ami : <span class="code big-code">${esc(D.code)}</span></p><p class="small muted">Le binôme est fait dès qu'il l'accepte.</p><button class="small quiet" id="d-drop">Retirer mon code</button>`
    : '<button class="primary" id="d-new">Créer mon code</button>'}
      <h3>J'ai reçu un code de binôme</h3>
      <form id="d-form" class="row"><input id="d-code" class="code-input" maxlength="8" placeholder="K7XP2Q" style="max-width:180px" aria-label="Code de binôme" autocomplete="off"><button class="small">Vérifier</button></form><div id="d-out"></div></div>`;
  drop('Code retiré');
  root.querySelector('#d-new')?.addEventListener('click', () => act(() => api('/me/journee/binome', { method: 'POST' }), 'Code créé'));
  root.querySelector('#d-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = root.querySelector('#d-code').value.trim(); const out = root.querySelector('#d-out'); if (!code) return;
    try {
      const o = await api(`/me/journee/binome/${encodeURIComponent(code)}`);
      out.innerHTML = `<p>C'est le code de <strong>${esc(o.first_name)}</strong>.</p><button class="primary small" type="button">Former le binôme</button>`;
      out.querySelector('button').addEventListener('click', () => act(() => api('/me/journee/binome/accept', { method: 'POST', body: { code } }), 'Binôme formé'));
    } catch (err) { out.innerHTML = `<p class="alert warn">${esc(err.message)}</p>`; }
  });
}
