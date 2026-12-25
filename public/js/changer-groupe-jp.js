// Changer un inscrit de groupe dans son créneau (onglet Inscrits et créneaux) : une fenêtre montre l'effectif et les noms
// de chaque groupe, rien ne s'enregistre avant la confirmation. Les autres inscrits ne bougent pas.
import { api, esc, toast } from './ui.js';

const people = (n) => `${n} inscrit${n > 1 ? 's' : ''}`;

export async function askGroup(jp, p, { visible, mailReady, done }) {
  const slot = (await api(`/jp/${jp.id}/plan`)).slots.find((s) => s.id === p.slot_id);
  if (!slot) throw new Error('Ce créneau n\'existe plus : recharge la page.');
  const tell = visible && !!p.email && mailReady;
  const d = document.createElement('dialog'); d.className = 'move'; d.setAttribute('aria-labelledby', 'gr-title');
  d.innerHTML = `<h2 id="gr-title">Changer de groupe</h2>
    <p><strong>${esc(p.first_name)} ${esc(p.last_name)}</strong><br><span class="muted">Actuellement : groupe ${p.group_no}, ${people(slot.groups[p.group_no - 1]?.members.length || 0)}. Le créneau ne change pas.</span></p>
    ${slot.groups.filter((g) => g.group !== p.group_no).map((g) => `<label class="check move-opt"><input type="radio" name="gr-to" value="${g.group}">
      <span><strong>Groupe ${g.group}</strong>, ${people(g.members.length)}<br><span class="small muted">${g.members.map(esc).join(', ') || 'Personne pour l\'instant'}</span></span></label>`).join('')}
    <div data-note></div>
    <div class="row" style="margin-top:14px;gap:8px"><span class="row" style="gap:8px" data-acts></span><button class="quiet" data-no>Annuler</button></div>`;
  const shut = () => { d.close(); d.remove(); };
  const go = async (to, notify) => {
    d.querySelectorAll('button, input').forEach((b) => { b.disabled = true; }); // un double clic enverrait deux e-mails
    try {
      const r = await api(`/participants/${p.id}`, { method: 'PATCH', body: { group_no: to, group_from: p.group_no, notify } });
      const lost = notify && !r.told?.sent;
      shut();
      toast(`${p.first_name} ${p.last_name} : groupe ${to}${notify ? (lost ? '. Changement fait, mais l\'e-mail n\'est pas parti' : ', e-mail envoyé') : ''}`, lost ? 'error' : undefined);
      await done();
    } catch (e) { shut(); toast(e.message, 'error'); }
  };
  const show = () => {
    const to = Number(d.querySelector('[name="gr-to"]:checked')?.value) || null;
    const n = to ? slot.groups[to - 1].members.length + 1 : 0;
    const notes = !to ? [] : [
      `Le groupe ${to} passera à ${people(n)}. Son ordre de passage dans les ateliers sera celui du groupe ${to}.`,
      visible && !tell && (p.email ? 'Les e-mails ne sont pas configurés : à prévenir toi-même.' : 'Il n\'y a pas d\'adresse e-mail : à prévenir toi-même.'),
    ].filter(Boolean);
    d.querySelector('[data-note]').innerHTML = notes.length ? `<div class="alert info small">${notes.join('<br>')}</div>` : '';
    d.querySelector('[data-acts]').innerHTML = !to ? '<button class="primary" disabled>Confirmer</button>'
      : `${tell ? '<button class="primary" data-go="1">Changer et prévenir par e-mail</button>' : ''}<button class="${tell ? '' : 'primary'}" data-go="">${tell ? 'Sans prévenir' : 'Confirmer'}</button>`;
    d.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => go(to, !!b.dataset.go)));
  };
  d.addEventListener('change', show);
  d.querySelector('[data-no]').addEventListener('click', shut);
  d.addEventListener('close', () => d.remove());
  window.addEventListener('hashchange', shut, { once: true }); // retour arrière : la fenêtre ne reste pas sur une autre page
  document.body.append(d); show(); d.showModal();
}
