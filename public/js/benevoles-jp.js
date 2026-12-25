// Bénévoles des journées procédure : le formulaire public et l'onglet des organisateurs.
// Les postes portent le nom que les organisateurs leur donnent, avec le nombre voulu par demi-journée.
import { api, esc, toast, setTitle, downloadCsv, confirmBox } from './ui.js';
import { benevoleCover } from './jp-shared.js';
import { shortLinkBox } from './liens.js';

const longDay = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
const halfOf = (s) => (String(s.start_time) < '12:00' ? 'matin' : 'après-midi');
const slotLabel = (s) => `${shortDay(s.day)} ${halfOf(s)}`;
const name = (p) => `${p.first_name} ${p.last_name}`;

// ---------- formulaire public ----------
export async function publicJpBenevoleForm(app, jpId) {
  let J;
  try { J = await api(`/public/jp/${jpId}/benevoles`); } catch { app.innerHTML = '<p class="alert error">Journée introuvable.</p>'; return; }
  setTitle(`Bénévoles, ${J.name}`);
  if (!J.open) { app.innerHTML = `<div class="narrow"><h1>${esc(J.name)}</h1><p class="panel">Les inscriptions des bénévoles ne sont pas ouvertes pour l'instant.</p></div>`; return; }
  const byDay = {}; for (const s of J.slots) (byDay[s.day] ||= []).push(s);
  app.innerHTML = `<div class="narrow" style="max-width:680px">
    <h1>Devenir bénévole aux journées procédure</h1>
    <p class="lede">${esc(J.name)}</p>
    <div class="panel ev-why">
      <p>Chaque année, l'OMAS organise des journées procédure pour les externes : ils s'entraînent aux gestes des ECOS en petits groupes, atelier après atelier. Pour que tout roule, on a besoin de bénévoles, sur la demi-journée de ton choix.</p>
      <div class="ev-steps">
        <div><b>Avant</b><span>Tu nous dis tes demi-journées et les postes qui te plaisent. On te confirme ton poste par e-mail.</span></div>
        <div><b>Sur place</b><span>Tu arrives un peu avant le début : on t'explique ton poste, et tu fais partie de l'équipe de la journée.</span></div>
      </div>
    </div>
    <form id="bf" class="panel">
      <div class="grid cols-2" style="gap:10px"><div><label for="b-ln" style="margin-top:0">Nom</label><input id="b-ln" name="last_name" required autocomplete="family-name"></div>
        <div><label for="b-fn" style="margin-top:0">Prénom</label><input id="b-fn" name="first_name" required autocomplete="given-name"></div></div>
      <div class="grid cols-2" style="gap:10px"><div><label for="b-em">E-mail</label><input id="b-em" name="email" type="email" required autocomplete="email"></div>
        <div><label for="b-ph">Téléphone <span class="hint">(facultatif)</span></label><input id="b-ph" name="phone" autocomplete="tel"></div></div>
      <label for="b-yr">Ton année d'études ou ta fonction <span class="hint">(facultatif)</span></label><input id="b-yr" name="year" maxlength="60" placeholder="DFGSM3, DFASM1, interne…">
      <fieldset><legend>Tes demi-journées</legend>
        <div class="vol-days">${Object.keys(byDay).map((d) => `<div class="vol-day"><strong>${esc(longDay(d))}</strong>
          <div class="seg small">${byDay[d].map((s) => `<label class="pick"><input type="checkbox" name="slots" value="${s.id}"><span>${s.half === 'matin' ? 'Matin' : 'Après-midi'}</span></label>`).join('')}</div></div>`).join('')}</div></fieldset>
      <fieldset class="vol-roles"><legend>Les postes qui te plairaient</legend>
        <div class="ev-disc">${J.posts.map((p) => `<label class="pick"><input type="checkbox" name="posts" value="${esc(p.id)}"><span>${esc(p.name)}</span></label>`).join('')}
          <label class="pick"><input type="checkbox" name="posts" value="any"><span>Peu importe</span></label></div></fieldset>
      <label for="b-no">Des remarques ou des questions ? <span class="hint">(facultatif)</span></label><textarea id="b-no" name="note" rows="3" placeholder="Je ne peux venir qu'à partir de 10 h…"></textarea>
      <p class="small muted">Tes coordonnées servent uniquement à organiser les journées procédure d'OMAS Externat et à te recontacter pour les prochaines. <a href="#/confidentialite" target="_blank">En savoir plus</a>.</p>
      <div class="form-send"><button class="primary">Je propose mon aide</button></div>
    </form><div id="bf-out"></div></div>`;
  app.querySelector('#bf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const body = Object.fromEntries(fd); body.slots = fd.getAll('slots').map(Number); body.posts = fd.getAll('posts');
    if (!body.slots.length) { toast('Coche au moins une demi-journée.', 'error'); return; }
    if (!body.posts.length) { toast('Coche au moins un poste, ou « Peu importe ».', 'error'); return; }
    try {
      const r = await api(`/public/jp/${jpId}/benevoles`, { method: 'POST', body });
      app.querySelector('#bf').remove();
      app.querySelector('#bf-out').innerHTML = `<div class="alert ok"><strong>Merci, c'est noté${r.updated ? ' (ta réponse est mise à jour)' : ''} !</strong>
        <p>Tu reçois un e-mail de confirmation. On te recontacte pour te dire ton poste et l'heure à laquelle on t'attend.</p></div>`;
    } catch (err) { toast(err.message, 'error'); }
  });
}

// ---------- onglet des organisateurs ----------
export async function jpBenevolesTab(box, jp) {
  const [R, slots] = await Promise.all([api(`/jp/${jp.id}/benevoles`), api(`/jp/${jp.id}/slots`)]);
  if (R.missing_migration) { box.innerHTML = '<p class="alert warn">La table des bénévoles n\'existe pas encore : il faut coller la migration 0017 dans la console D1 (voir État du système).</p>'; return; }
  let posts = R.posts; const people = R.rows; let isOpen = R.open; let whatsapp = R.whatsapp || ''; let waDraft = whatsapp;
  const link = `${location.origin}/#/benevole-jp/${jp.id}`;
  let open = slots[0]?.id || null;
  let editing = !posts.length;
  const wants = (p, id) => p.posts.includes(id);
  const reload = () => jpBenevolesTab(box, jp);

  const draw = () => {
    const C = benevoleCover(posts, slots, people);
    const s = slots.find((x) => x.id === open);
    const avail = s ? people.filter((p) => p.slots.includes(s.id)) : [];
    const cov = s ? C.bySlot[s.id] : {};
    const slotFill = (sid) => posts.reduce((a, p) => a + Math.min(C.bySlot[sid][p.id].got, p.count), 0);
    const perSlot = posts.reduce((a, p) => a + p.count, 0);
    const state = !posts.length ? 'Commence par définir les postes' : isOpen ? 'Inscriptions ouvertes' : 'Inscriptions fermées';
    box.innerHTML = `
      <div class="panel"><div class="row between"><div><h2 style="margin:0">Postes de bénévoles</h2>
          <p class="small muted" style="margin:4px 0 0">Donne à chaque poste le nom que tu veux, et le nombre de bénévoles qu'il faut par demi-journée. Ces postes valent pour cette journée procédure.</p></div>
          ${editing ? '' : '<button class="small" id="bp-edit">Modifier les postes</button>'}</div>
        ${editing ? `<form id="bp-form" style="margin-top:12px"><div id="bp-rows"></div>
            <div class="row" style="margin-top:10px"><button type="button" class="small" id="bp-add">Ajouter un poste</button><span class="spacer"></span>
              ${posts.length ? '<button type="button" class="small quiet" id="bp-cancel">Annuler</button>' : ''}<button class="small primary">Enregistrer les postes</button></div></form>`
          : `<div class="bp-list">${posts.map((p) => `<span class="bp-chip"><strong>${esc(p.name)}</strong><span>${p.count} par demi-journée</span></span>`).join('')}</div>`}
      </div>

      ${posts.length ? `<details class="guide" ${people.length ? '' : 'open'}><summary><span><strong>Lien de recrutement des bénévoles</strong>
        <span class="small muted">${state} : le lien à partager et l'ouverture des inscriptions</span></span></summary>
        <div class="fold"><div class="row between"><div class="small muted">Chacun indique ses demi-journées et les postes qui lui plaisent, et reçoit une confirmation par e-mail.</div>
        <label class="check" style="margin:0"><input type="checkbox" id="bn-open" ${isOpen ? 'checked' : ''}><span>Inscriptions ouvertes</span></label></div>
        <div id="bn-short" style="margin-top:10px"></div>
        <div class="row small" style="margin-top:8px"><span class="muted">Lien complet :</span><a href="${esc(link)}" target="_blank">${esc(link.replace(/^https?:\/\//, ''))}</a><button class="small quiet" id="bn-copy">Copier</button></div></div></details>

      <div class="facts"><div><div class="v">${people.length}</div><div class="l">bénévole${people.length > 1 ? 's' : ''} inscrit${people.length > 1 ? 's' : ''}</div></div>
        ${slots.map((x) => `<div><div class="v">${slotFill(x.id)}<span class="faint"> / ${perSlot}</span></div><div class="l">${esc(slotLabel(x))}</div></div>`).join('')}</div>

      ${slots.length ? `<h2>Qui fait quoi</h2>
      <div class="seg vol-hd" role="tablist">${slots.map((x) => `<button type="button" data-slot="${x.id}" class="${x.id === open ? 'on' : ''}" aria-selected="${x.id === open}">${esc(slotLabel(x))}
        <span class="pill ${slotFill(x.id) === perSlot && perSlot ? 'ok' : slotFill(x.id) ? 'warn' : ''}">${slotFill(x.id)}/${perSlot}</span></button>`).join('')}</div>
      <div class="bp-list" style="margin:12px 0">${posts.map((p) => { const c = cov[p.id]; return `<span class="bp-chip ${c.got >= c.need && c.need ? 'ok' : c.got > c.need ? 'over' : ''}"><strong>${esc(p.name)}</strong><span>${c.got} / ${c.need}${c.got > c.need ? ' (en trop)' : ''}</span></span>`; }).join('')}</div>
      <div class="row between" style="margin:10px 0"><span class="small muted">${avail.length} bénévole${avail.length > 1 ? 's' : ''} disponible${avail.length > 1 ? 's' : ''} sur ce créneau. ★ : a demandé ce poste. Chaque choix est enregistré aussitôt.</span>
        <div class="row"><button class="small" id="bn-auto">Compléter automatiquement</button></div></div>
      ${avail.length ? `<div class="table-wrap"><table><thead><tr><th>Bénévole</th><th>Souhaits</th><th>Poste sur ce créneau</th></tr></thead><tbody>
        ${avail.map((p) => { const cur = posts.some((x) => x.id === p.assign[s.id]) ? p.assign[s.id] : '';
          return `<tr><td><strong>${esc(name(p))}</strong>${p.year ? `<div class="small muted">${esc(p.year)}</div>` : ''}</td>
          <td class="small">${p.posts.map((id) => (id === 'any' ? 'Peu importe' : esc(posts.find((x) => x.id === id)?.name || ''))).filter(Boolean).join(', ')}</td>
          <td><select data-b="${p.id}" aria-label="Poste de ${esc(name(p))}"><option value="">Pas placé</option>
            ${posts.map((x) => `<option value="${esc(x.id)}" ${x.id === cur ? 'selected' : ''}>${wants(p, x.id) ? '★ ' : ''}${esc(x.name)}</option>`).join('')}</select></td></tr>`; }).join('')}
      </tbody></table></div>` : '<p class="panel">Aucun bénévole ne s\'est inscrit sur ce créneau pour l\'instant.</p>'}
      <form class="panel" id="bn-wa" style="margin-top:14px"><label for="bn-wa-url" style="margin-top:0">Groupe WhatsApp des bénévoles <span class="hint">(facultatif)</span></label>
        <div class="row"><input id="bn-wa-url" value="${esc(waDraft)}" maxlength="200" inputmode="url" autocomplete="off" placeholder="https://chat.whatsapp.com/…" style="flex:1 1 240px"><button class="small primary">Enregistrer le lien</button></div>
        <p class="small muted" style="margin:6px 0 0">Dans WhatsApp : infos du groupe, puis « Inviter via un lien ». Les bénévoles placés le reçoivent dans leur e-mail. Vide le champ pour le retirer.</p></form>
      <div class="row" style="margin-top:12px"><button class="small" id="bn-notify">Prévenir les bénévoles placés</button>
        <span class="small muted">Un e-mail à chacun : son poste, le jour, l'heure, le lieu, les ateliers avec leur étage${whatsapp ? ' et le lien du groupe WhatsApp' : ''}.</span></div>`
      : '<p class="alert info">Ajoute d\'abord les jours de la journée (Réglages) pour placer les bénévoles.</p>'}

      <h2>Inscrits</h2>
      ${people.length ? `<div class="row" style="margin-bottom:8px"><span class="spacer"></span><button class="small" id="bn-csv">Exporter (CSV)</button></div>
      <div class="table-wrap"><table><thead><tr><th>Bénévole</th><th>Demi-journées</th><th>Postes souhaités</th><th>Placé</th><th></th></tr></thead><tbody>
        ${people.map((p) => `<tr data-p="${p.id}"><td><strong>${esc(name(p))}</strong>${p.year ? `<div class="small muted">${esc(p.year)}</div>` : ''}
          <div class="small muted">${esc(p.email)}${p.phone ? `, ${esc(p.phone)}` : ''}</div>${p.note ? `<div class="small">${esc(p.note)}</div>` : ''}</td>
          <td class="small">${p.slots.map((id) => slots.find((x) => x.id === id)).filter(Boolean).map((x) => esc(slotLabel(x))).join('<br>')}</td>
          <td class="small">${p.posts.map((id) => (id === 'any' ? 'Peu importe' : esc(posts.find((x) => x.id === id)?.name || ''))).filter(Boolean).join(', ')}</td>
          <td class="small">${slots.map((x) => ({ x, post: posts.find((q) => q.id === p.assign[x.id]) })).filter((y) => y.post).map((y) => `${esc(slotLabel(y.x))} : ${esc(y.post.name)}`).join('<br>') || '<span class="faint">non</span>'}</td>
          <td><button class="small quiet danger" data-del>Retirer</button></td></tr>`).join('')}</tbody></table></div>`
      : '<p class="panel">Personne pour l\'instant. Ouvre les inscriptions et partage le lien.</p>'}` : ''}`;
    bind(s);
  };

  // lignes du formulaire des postes
  const postRow = (p = {}) => `<div class="row bp-row" data-id="${esc(p.id || '')}"><input name="name" value="${esc(p.name || '')}" maxlength="40" placeholder="Nom du poste (accueil, logistique, photos…)" aria-label="Nom du poste" style="flex:1 1 200px">
    <input name="count" type="number" min="0" max="50" value="${p.count ?? 1}" aria-label="Nombre par demi-journée" style="width:84px;flex:0 0 84px"><span class="small muted">par demi-journée</span>
    <button type="button" class="small quiet danger" data-rm>Retirer</button></div>`;

  const place = async (p, slotId, postId) => {
    const r = await api(`/jp-benevoles/${p.id}`, { method: 'PATCH', body: { slot_id: slotId, post_id: postId || null } });
    p.assign = r.assign;
  };

  const bind = (s) => {
    box.querySelector('#bp-edit')?.addEventListener('click', () => { editing = true; draw(); });
    const form = box.querySelector('#bp-form');
    if (form) {
      const rows = form.querySelector('#bp-rows');
      rows.innerHTML = (posts.length ? posts : [{}]).map(postRow).join('');
      const wire = () => rows.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = () => { b.closest('.bp-row').remove(); }; });
      wire();
      form.querySelector('#bp-add').addEventListener('click', () => { rows.insertAdjacentHTML('beforeend', postRow()); wire(); rows.lastElementChild.querySelector('input').focus(); });
      form.querySelector('#bp-cancel')?.addEventListener('click', () => { editing = false; draw(); });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const next = [...rows.querySelectorAll('.bp-row')].map((r) => ({ id: r.dataset.id, name: r.querySelector('[name=name]').value, count: r.querySelector('[name=count]').value })).filter((p) => p.name.trim());
        const gone = posts.filter((p) => !next.some((n) => n.id === p.id) && people.some((b) => Object.values(b.assign).includes(p.id)));
        if (gone.length && !confirmBox(`Des bénévoles sont placés sur ${gone.map((p) => `« ${p.name} »`).join(', ')}. Retirer ce poste les libère. Continuer ?`)) return;
        try { await api(`/jp/${jp.id}/benevoles/posts`, { method: 'PUT', body: { posts: next } }); toast('Postes enregistrés'); reload(); } catch (err) { toast(err.message, 'error'); }
      });
    }
    box.querySelector('#bn-open')?.addEventListener('change', async (e) => {
      try { await api(`/jp/${jp.id}`, { method: 'PATCH', body: { benevoles_open: e.target.checked ? 1 : 0 } }); isOpen = e.target.checked; toast(isOpen ? 'Inscriptions des bénévoles ouvertes' : 'Inscriptions des bénévoles fermées'); }
      catch (err) { toast(err.message, 'error'); e.target.checked = !e.target.checked; }
    });
    box.querySelector('#bn-copy')?.addEventListener('click', async () => { await navigator.clipboard?.writeText(link).catch(() => {}); toast('Lien complet copié'); });
    const short = box.querySelector('#bn-short');
    if (short) { const yy = String(jp.starts_on || '').slice(2, 4); shortLinkBox(short, `#/benevole-jp/${jp.id}`, { placeholder: yy ? `benevoles-jp${yy}` : 'benevoles-jp' }); }
    box.querySelectorAll('[data-slot]').forEach((b) => b.addEventListener('click', () => { open = Number(b.dataset.slot); draw(); }));
    box.querySelectorAll('[data-b]').forEach((sel) => sel.addEventListener('change', async () => {
      const p = people.find((x) => x.id === Number(sel.dataset.b));
      try { await place(p, s.id, sel.value); draw(); } catch (err) { toast(err.message, 'error'); draw(); }
    }));
    // complète le créneau ouvert : d'abord ceux qui ont demandé le poste, puis ceux à qui peu importe
    box.querySelector('#bn-auto')?.addEventListener('click', async () => {
      const left = Object.fromEntries(posts.map((p) => [p.id, p.count - people.filter((b) => b.assign[s.id] === p.id).length]));
      const free = people.filter((b) => b.slots.includes(s.id) && !posts.some((p) => p.id === b.assign[s.id]));
      let n = 0;
      try {
        for (const pass of ['wish', 'any']) {
          for (const b of free) {
            if (posts.some((p) => p.id === b.assign[s.id])) continue;
            const post = posts.find((p) => left[p.id] > 0 && (pass === 'wish' ? b.posts.includes(p.id) : b.posts.includes('any')));
            if (!post) continue;
            await place(b, s.id, post.id); left[post.id]--; n++;
          }
        }
        toast(n ? `${n} bénévole${n > 1 ? 's' : ''} placé${n > 1 ? 's' : ''}. Vérifie le créneau.` : 'Personne à placer de plus sur ce créneau.');
      } catch (err) { toast(err.message, 'error'); }
      draw();
    });
    box.querySelector('#bn-wa-url')?.addEventListener('input', (e) => { waDraft = e.target.value; });
    box.querySelector('#bn-wa')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const r = await api(`/jp/${jp.id}/benevoles/whatsapp`, { method: 'PUT', body: { url: waDraft } });
        whatsapp = r.url; waDraft = r.url; toast(whatsapp ? 'Lien WhatsApp enregistré' : 'Lien WhatsApp retiré'); draw();
      } catch (err) { toast(err.message, 'error'); }
    });
    box.querySelector('#bn-notify')?.addEventListener('click', async () => {
      if (waDraft.trim() !== whatsapp) { toast('Enregistre d\'abord le lien WhatsApp.', 'error'); return; }
      const wa = `Groupe WhatsApp : ${whatsapp || 'pas de lien'}`;
      if (!confirmBox(jp.place ? `Envoyer à chaque bénévole placé un e-mail avec son poste, le jour, l'heure et le lieu ?\n\nLieu : ${jp.place}\n${wa}`
        : `Attention : le lieu n'est pas rempli, il manquera dans l'e-mail. Tu peux l'ajouter dans l'onglet Réglages.\n${wa}\n\nEnvoyer quand même à chaque bénévole placé son poste, le jour et l'heure ?`)) return;
      try { const r = await api(`/jp/${jp.id}/benevoles/notify`, { method: 'POST' }); toast(r.ready ? `${r.sent} e-mail(s) envoyé(s) sur ${r.total}` : `E-mails non configurés : rien n'est parti (${r.total} prévu(s))`, r.ready && r.sent === r.total ? 'ok' : 'error'); } catch (err) { toast(err.message, 'error'); }
    });
    box.querySelector('#bn-csv')?.addEventListener('click', () => downloadCsv(`benevoles-jp-${jp.id}.csv`, [['Nom', 'Prénom', 'E-mail', 'Téléphone', 'Année ou fonction', 'Demi-journées', 'Postes souhaités', 'Placé', 'Remarque'],
      ...people.map((p) => [p.last_name, p.first_name, p.email, p.phone, p.year, p.slots.map((id) => slots.find((x) => x.id === id)).filter(Boolean).map(slotLabel).join(', '),
        p.posts.map((id) => (id === 'any' ? 'Peu importe' : posts.find((x) => x.id === id)?.name || '')).filter(Boolean).join(', '),
        slots.map((x) => ({ x, post: posts.find((q) => q.id === p.assign[x.id]) })).filter((y) => y.post).map((y) => `${slotLabel(y.x)} : ${y.post.name}`).join(', '), p.note])]));
    box.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      const p = people.find((x) => x.id === Number(b.closest('tr').dataset.p));
      if (!confirmBox(`Retirer ${name(p)} des bénévoles ?`)) return;
      try { await api(`/jp-benevoles/${p.id}`, { method: 'DELETE' }); reload(); } catch (err) { toast(err.message, 'error'); }
    }));
  };
  draw();
}
