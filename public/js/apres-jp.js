// Après une journée procédure : page des absents (accès suspendu), formulaire de retour des présents, onglet des organisateurs
import { api, esc, nl, toast, longDate, frDate, setTitle, atelierPlate, downloadCsv, confirmBox } from './ui.js';
import { MOTIFS, STATION_Q, GENERAL_Q, PROJET_Q, PROJET_TEXTE, MOMENTS, cleanRetour, cleanJustification, mean, tally, stationAnswers } from './apres-jp-shared.js';
import { state as appState, route } from './app.js';

const hm = (t) => String(t || '').replace(':', ' h ');
const refreshMe = async () => { appState.me = await api('/me'); };

// ---------- absent ----------

export async function absenceView(app) {
  setTitle('Ton absence');
  const A = await api('/me/absence');
  if (!A.blocked) { await refreshMe(); location.hash = '#/journee'; return route(); }
  const J = A.justification;
  let editing = !J;
  const draw = () => {
    app.innerHTML = `<div class="narrow">
      <h1>Nous ne t'avons pas vu(e)</h1>
      <p class="lede">${esc(A.first_name)}, tu avais une place à « ${esc(A.jp)} »${A.day ? `, le ${esc(longDate(A.day).toLowerCase())}` : ''}. Nous espérons que tout va bien pour toi.</p>
      <div class="panel">
        <p style="margin-top:0">Un imprévu, ça arrive à tout le monde. Mais les événements du pôle OMAS Externat sont faits par des internes bénévoles, et c'est une grosse organisation : quand quelqu'un ne vient pas, nous avons vraiment besoin d'être prévenus en amont.</p>
        <p><strong>Pour l'instant, ton espace et ta participation à nos prochains événements sont en pause.</strong></p>
        <p style="margin-bottom:0">Raconte-nous ce qui s'est passé, en quelques mots. Les organisateurs liront ta réponse avec attention, puis décideront de la réouverture de ton accès.</p></div>
      ${editing ? `<form class="panel" id="abs"><h2 style="margin-top:0">Expliquer mon absence</h2>
        <label for="ab-m">Motif</label><select id="ab-m" name="motif" required><option value="">Choisir</option>${MOTIFS.map((m) => `<option ${J?.motif === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select>
        <fieldset class="ap-choice"><legend>Avais-tu prévenu quelqu'un avant la journée ?</legend><div class="ap-opts">
          ${[['oui', 'Oui'], ['non', 'Non']].map(([k, l]) => `<label><input type="radio" name="prevenu" value="${k}" ${J?.prevenu === k ? 'checked' : ''} required><span>${l}</span></label>`).join('')}</div></fieldset>
        <label for="ab-t">Que s'est-il passé ? <span class="hint">(si tu avais prévenu, dis qui et comment)</span></label>
        <textarea id="ab-t" name="texte" rows="6" maxlength="2000" required>${esc(J?.texte || '')}</textarea>
        <p class="small muted">Si c'est une raison de santé, dis-le simplement, sans détail médical.</p>
        <div class="row"><button class="primary">Envoyer ma réponse</button>${J ? '<button type="button" id="ab-x">Annuler</button>' : ''}</div></form>`
      : `<div class="panel"><h2 style="margin-top:0">Merci pour ta réponse</h2><p class="small muted">Envoyée le ${esc(new Date(A.justified_at).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))}. Les organisateurs vont la lire avec attention.</p>
        <p><strong>${esc(J.motif)}</strong><br>${nl(J.texte)}</p><button class="small" id="ab-e">Modifier</button></div>`}
    </div>`;
    app.querySelector('#ab-e')?.addEventListener('click', () => { editing = true; draw(); });
    app.querySelector('#ab-x')?.addEventListener('click', () => { editing = false; draw(); });
    app.querySelector('#abs')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const r = cleanJustification(Object.fromEntries(new FormData(e.target)));
      if (r.errors.length) { toast(r.errors[0], 'error'); return; }
      const b = e.target.querySelector('button.primary'); b.disabled = true;
      try { await api('/me/absence', { method: 'POST', body: r.value }); toast('Réponse envoyée, merci'); absenceView(app); }
      catch (err) { b.disabled = false; toast(err.message, 'error'); }
    });
  };
  draw();
}

// ---------- présent : bandeau dans « Ma journée », puis formulaire ----------

export function apresBanner(box) {
  const s = appState.me?.apres;
  box.innerHTML = s === 'retour' ? `<div class="panel ap-call"><div><strong>Ton retour ouvre les fiches procédures</strong><div class="small muted">Quelques minutes, sans ton nom. Sois le plus critique possible.</div></div><a class="btn primary" href="#/retour">Donner mon retour</a></div>`
    : s === 'rendu' ? '<div class="panel ap-call"><div><strong>Merci pour ton retour</strong><div class="small muted">Les fiches procédures te sont ouvertes.</div></div><a class="btn primary" href="#/fiches">Voir les fiches</a></div>'
    : s === 'excuse' ? '<div class="panel ap-call"><div><strong>Ton absence est excusée</strong><div class="small muted">Les fiches procédures te sont ouvertes.</div></div><a class="btn primary" href="#/fiches">Voir les fiches</a></div>'
    : s === 'a_verifier' ? '<p class="alert warn">Ta présence n\'a pas été enregistrée à l\'accueil. Si tu étais là, réponds à l\'e-mail des organisateurs : ils la corrigeront, et tu pourras donner ton retour et ouvrir les fiches procédures.</p>' : '';
}

export async function retourView(app) {
  setTitle('Ton retour');
  const R = await api('/me/journee/retour');
  if (R.state !== 'retour') { await refreshMe(); location.hash = R.state === 'rendu' ? '#/fiches' : '#/journee'; return; }
  // brouillon gardé sur l'appareil jusqu'à l'envoi
  const KEY = `ines_retour_${appState.me.subject_id}`;
  let D = {};
  try { D = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* pas de brouillon */ }
  D = { general: {}, stations: {}, projet: {}, ...D };
  for (const a of R.ateliers) D.stations[a.id] ||= {};
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch { /* navigation privée */ } };
  const at = (p) => p.split('.').reduce((o, k) => o[k], D);

  const stars = (p, [k, l, h]) => `<div class="fb-q" role="group" aria-label="${esc(l)}"><span><span class="fb-l">${esc(l)}</span>${h ? `<br><span class="small muted">${esc(h)}</span>` : ''}</span>
    <span class="fb-stars">${[1, 2, 3, 4, 5].map((v) => `<button type="button" data-p="${p}" data-star="${k}" data-v="${v}" aria-label="${v} sur 5" aria-pressed="${at(p)[k] === v}" class="${v <= (at(p)[k] || 0) ? 'on' : ''}">★</button>`).join('')}</span></div>`;
  const choice = (p, k, l, opts, multi) => `<fieldset class="ap-choice"><legend>${esc(l)}</legend><div class="ap-opts">${opts.map(([v, t]) => `<label><input type="${multi ? 'checkbox' : 'radio'}" name="${p}.${k}" data-p="${p}" data-k="${k}" value="${v}" ${(multi ? (at(p)[k] || []).includes(v) : at(p)[k] === v) ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div></fieldset>`;
  const area = (p, [k, l, required]) => `<label for="${p}.${k}">${esc(l)}${required ? '' : ' <span class="hint">(facultatif)</span>'}</label><textarea id="${p}.${k}" data-p="${p}" data-k="${k}" rows="2" maxlength="2000">${esc(at(p)[k] || '')}</textarea>`;
  const block = (p, Q) => Q.stars.map((q) => stars(p, q)).join('') + Q.choice.map(([k, l, o]) => choice(p, k, l, o)).join('') + Q.texts.map((q) => area(p, q)).join('');

  app.innerHTML = `<div class="narrow">
    <a class="back" href="#/journee">Ma journée</a>
    <h1>Ton retour</h1>
    <p class="lede">${esc(R.jp)}</p>
    <div class="panel"><p style="margin:0"><strong>Sois le plus critique possible</strong> : la durée, les intervenants, le matériel, l'organisation. C'est ce qui nous aide à faire mieux la prochaine fois.</p>
      <p class="small muted" style="margin-bottom:0">Tes réponses sont enregistrées sans ton nom : les organisateurs voient seulement ta demi-journée. Une fois envoyées, elles ne se modifient plus, et les fiches procédures s'ouvrent.</p></div>
    <h2>Atelier par atelier</h2>
    ${R.ateliers.map((a) => `<section class="panel" data-at="${a.id}"><div class="row">${atelierPlate(a.code, a.emoji, 'lg')}<h3 style="margin:0;flex:1">${esc(a.title || 'Atelier')}</h3></div>
      <label class="check"><input type="checkbox" data-skip="${a.id}" ${D.stations[a.id].pas_fait ? 'checked' : ''}><span>Je n'ai pas fait cet atelier</span></label>
      <div class="ap-body" ${D.stations[a.id].pas_fait ? 'hidden' : ''}>${block(`stations.${a.id}`, STATION_Q)}</div></section>`).join('')}
    <h2>La journée en général</h2>
    <section class="panel">${block('general', GENERAL_Q)}</section>
    <h2>Un projet, ton avis</h2>
    <section class="panel"><p style="margin-top:0">Une fois par mois, nous mettrions <strong>6 salles</strong> à disposition de <strong>6 groupes de 3 D3</strong>. Vous créez vous-mêmes les stations et vous vous les faites passer, en tournantes.</p>
      ${choice('projet', 'interet', ...PROJET_Q.interet)}
      <div id="pj" ${['oui', 'peut-etre'].includes(D.projet.interet) ? '' : 'hidden'}>${['ecrire', 'groupe', 'rythme'].map((k) => choice('projet', k, ...PROJET_Q[k])).join('')}
        ${choice('projet', 'moments', 'Quand pourrais-tu venir ? (plusieurs choix possibles)', MOMENTS, true)}
        <label class="check"><input type="checkbox" data-contact ${D.projet.contact ? 'checked' : ''}><span>Recontactez-moi pour ce projet<br><span class="small muted">Les organisateurs verront ton nom dans la liste des intéressés, jamais à côté de tes réponses.</span></span></label></div>
      ${area('projet', ['texte', PROJET_TEXTE])}</section>
    <p class="alert error" id="miss" role="alert" hidden></p>
    <button class="primary" id="send">Envoyer et ouvrir les fiches</button></div>`;

  const $ = (x) => app.querySelector(x);
  const root = app.firstElementChild;
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-star]'); if (!b) return;
    const v = Number(b.dataset.v); at(b.dataset.p)[b.dataset.star] = v; save();
    b.parentElement.querySelectorAll('button').forEach((x) => { const n = Number(x.dataset.v); x.classList.toggle('on', n <= v); x.setAttribute('aria-pressed', n === v); });
  });
  root.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.skip) { D.stations[t.dataset.skip].pas_fait = t.checked; t.closest('section').querySelector('.ap-body').hidden = t.checked; }
    else if ('contact' in t.dataset) D.projet.contact = t.checked;
    else if (t.type === 'checkbox') at(t.dataset.p)[t.dataset.k] = [...root.querySelectorAll(`[name="${t.name}"]:checked`)].map((x) => x.value);
    else if (t.dataset.k) at(t.dataset.p)[t.dataset.k] = t.value;
    if (t.dataset.k === 'interet') $('#pj').hidden = t.value === 'non';
    save();
  });
  $('#send').addEventListener('click', async () => {
    const r = cleanRetour(D, R.ateliers); const m = $('#miss');
    m.hidden = !r.missing.length;
    if (r.missing.length) {
      m.textContent = `Il manque ${r.missing.length > 1 ? `${r.missing.length} réponses` : 'une réponse'}. ${r.missing.slice(0, 4).join(' / ')}${r.missing.length > 4 ? '…' : ''}`;
      m.scrollIntoView({ block: 'center' }); return;
    }
    $('#send').disabled = true;
    try {
      await api('/me/journee/retour', { method: 'POST', body: D });
      try { localStorage.removeItem(KEY); } catch { /* rien */ }
      await refreshMe(); toast('Merci ! Les fiches procédures sont ouvertes.'); location.hash = '#/fiches';
    } catch (e) { $('#send').disabled = false; toast(e.message, 'error'); }
  });
}

// ---------- onglet « Après la journée » ----------

const DECISION = { bloque: '<span class="pill ko">Accès suspendu</span>', excuse: '<span class="pill ok">Excusé</span>' };
const note = (v) => (v === null ? '–' : `${v.toFixed(1).replace('.', ',')} / 5`);

export async function apresTab(box, jp) {
  const D = await api(`/jp/${jp.id}/apres`);
  if (D.missing_migration) { box.innerHTML = `<p class="alert warn">${esc(D.missing_migration)}</p>`; return; }
  const slotName = (id) => { const s = D.slots.find((x) => x.id === id); return s ? `${frDate(s.day)}, ${hm(s.start_time)}` : 'Sans créneau'; };
  const todo = D.absents.filter((p) => !p.absence);
  const open = D.slots.filter((s) => !s.ended).length;
  const byName = (p) => `${p.first_name} ${p.last_name}`;

  const count = (list, opts) => `<span class="ap-tally">${tally(list, opts).map((t) => `<span>${esc(t.label)} <b>${t.n}</b></span>`).join('')}</span>`;
  const line = (l, v) => `<div class="fb-q"><span class="fb-l">${esc(l)}</span>${v}</div>`;
  const texts = (label, list) => { const l = list.filter((x) => x.t); return l.length ? `<details><summary>${esc(label)} <span class="faint">(${l.length})</span></summary><ul class="fb-comments">${l.map((x) => `<li>${nl(x.t)} <span class="small muted">${esc(slotName(x.s))}</span></li>`).join('')}</ul></details>` : ''; };
  const summary = (list, Q) => Q.stars.map(([k, l]) => line(l, `<strong>${note(mean(list.map((x) => x[k])))}</strong>`)).join('')
    + Q.choice.map(([k, l, o]) => line(l, count(list.map((x) => x[k]), o))).join('') + Q.texts.map(([k, l]) => texts(l, list.map((x) => ({ t: x[k], s: x.slot_id })))).join('');
  const general = D.retours.map((r) => ({ slot_id: r.slot_id, ...r.answers.general }));
  const projet = D.retours.map((r) => ({ slot_id: r.slot_id, ...r.answers.projet }));

  box.innerHTML = `
    ${open ? `<p class="alert info">${open > 1 ? `${open} créneaux ne sont pas finis` : 'Un créneau n\'est pas fini'} : ses absents apparaîtront ici à la fin.</p>` : ''}
    <div class="facts"><div><div class="v">${D.presents}</div><div class="l">présents</div></div><div><div class="v">${D.absents.length}</div><div class="l">absents</div></div>
      <div><div class="v">${D.retours.length}<span class="faint"> / ${D.presents}</span></div><div class="l">retours reçus</div></div><div><div class="v">${D.projet.length}</div><div class="l">à recontacter pour le projet</div></div></div>

    <h2>Absents</h2>
    <p class="small muted">Ce sont les inscrits non émargés. Si quelqu'un était là, corrige sa présence dans l'onglet <a href="#/admin/jp/${jp.id}/emargement">Émargement</a> : il sort de cette liste. Excuse d'abord ceux qui avaient prévenu (les fiches leur sont ouvertes), puis bloque les autres. Un accès suspendu ne montre plus que le message et le formulaire de justification.</p>
    ${todo.length ? `<button class="danger" id="ap-all">Bloquer ${todo.length > 1 ? `les ${todo.length} absents` : 'l\'absent'} à décider</button>` : ''}
    ${D.absents.map((p) => `<div class="panel ap-abs"><div class="row between"><div><strong>${esc(byName(p))}</strong> ${DECISION[p.absence] || '<span class="pill warn">À décider</span>'}
        <div class="small muted">${esc(slotName(p.slot_id))}</div></div>
        <div class="row">${p.absence !== 'excuse' ? `<button class="small" data-id="${p.id}" data-to="excuse">${p.absence ? 'Accepter et débloquer' : 'Excuser'}</button>` : ''}${p.absence !== 'bloque' ? `<button class="small danger" data-id="${p.id}" data-to="bloque">Bloquer</button>` : ''}</div></div>
      ${p.justification ? `<p style="margin-bottom:0"><strong>${esc(p.justification.motif)}</strong>, ${p.justification.prevenu === 'oui' ? 'dit avoir prévenu' : 'n\'avait pas prévenu'}<br>${nl(p.justification.texte)}</p>` : p.absence === 'bloque' ? '<p class="small muted" style="margin-bottom:0">Pas encore de justification.</p>' : ''}</div>`).join('') || '<p class="muted">Aucun absent pour l\'instant.</p>'}
    ${D.mail.ready && D.mail.absence ? `<p class="small muted">Bloquer ne prévient personne. Cet e-mail donne aux absents bloqués le lien du formulaire, une seule fois chacun.</p><button id="ap-mail-abs">Écrire ${D.mail.absence > 1 ? `aux ${D.mail.absence} absents bloqués` : 'à l\'absent bloqué'}</button>` : ''}

    <h2>E-mail aux étudiants</h2>
    <p class="small muted">« Les fiches procédures sont disponibles », avec le lien personnel de chacun. Il part aux présents, et aux absents excusés, qui ont les fiches sans donner de retour. Les absents bloqués ou à décider ne le reçoivent pas. Personne ne le reçoit deux fois.</p>
    ${!D.mail.ready ? '<p class="alert warn">Les e-mails ne sont pas configurés.</p>' : D.mail.n ? `<button class="primary" id="ap-mail">Envoyer à ${D.mail.n} étudiant${D.mail.n > 1 ? 's' : ''}</button>${D.mail.retour ? `<p class="small muted">Dont ${D.mail.retour} qui ${D.mail.retour > 1 ? 'doivent' : 'doit'} encore donner un retour : l'e-mail le demande.</p>` : ''}` : '<p class="muted">Personne à prévenir pour l\'instant.</p>'}

    <div class="row between"><h2>Retours</h2>${D.retours.length ? '<button class="small" id="ap-csv">Exporter (CSV)</button>' : ''}</div>
    ${D.retours.length ? `<section class="panel"><h3 style="margin-top:0">En général</h3>${summary(general, GENERAL_Q)}</section>
      ${D.ateliers.map((a) => { const l = stationAnswers(D.retours, a.id); return `<section class="panel"><div class="row">${atelierPlate(a.code, a.emoji, 'lg')}<h3 style="margin:0;flex:1">${esc(a.title || '')}</h3><span class="small muted">${l.length} réponse${l.length > 1 ? 's' : ''}</span></div>
        ${summary(l, STATION_Q)}
        <details><summary>Intervenants, créneau par créneau</summary>${D.slots.map((s) => { const x = l.filter((r) => r.slot_id === s.id); return x.length ? line(`${slotName(s.id)}${s.team[a.id]?.length ? ` : ${s.team[a.id].join(', ')}` : ''}`, `<strong>${note(mean(x.map((r) => r.intervenants)))}</strong>`) : ''; }).join('')}</details></section>`; }).join('')}`
      : '<p class="muted">Aucun retour pour l\'instant.</p>'}

    <h2>Projet : 6 salles, 6 groupes de 3 D3, une fois par mois</h2>
    ${projet.length ? `<section class="panel">${Object.entries(PROJET_Q).map(([k, [l, o]]) => line(l, count(projet.map((x) => x[k]), o))).join('')}${line('Quand pourrais-tu venir ?', count(projet.map((x) => x.moments || []), MOMENTS))}
      ${texts(PROJET_TEXTE, projet.map((x) => ({ t: x.texte, s: x.slot_id })))}</section>` : '<p class="muted">Aucune réponse pour l\'instant.</p>'}
    ${D.projet.length ? `<section class="panel"><h3 style="margin-top:0">À recontacter</h3><ul>${D.projet.map((p) => `<li>${esc(byName(p))}${p.email ? `, ${esc(p.email)}` : ''}${p.phone ? `, ${esc(p.phone)}` : ''}</li>`).join('')}</ul></section>` : ''}`;

  const decide = async (ids, absence) => { try { await api(`/jp/${jp.id}/absences`, { method: 'POST', body: { ids, absence } }); toast('Enregistré'); } catch (e) { toast(e.message, 'error'); } apresTab(box, jp); };
  const ask = (list) => confirmBox(`Bloquer l'accès de ${list.map(byName).join(', ')} ?\n\nÀ la prochaine visite, seuls le message et le formulaire de justification s\'afficheront.`);
  box.querySelector('#ap-all')?.addEventListener('click', () => { if (ask(todo)) decide(todo.map((p) => p.id), 'bloque'); });
  box.querySelectorAll('[data-to]').forEach((b) => b.addEventListener('click', () => {
    const p = D.absents.find((x) => String(x.id) === b.dataset.id);
    if (b.dataset.to === 'excuse' || ask([p])) decide([p.id], b.dataset.to);
  }));
  const mailButton = (sel, path, n, who) => box.querySelector(sel)?.addEventListener('click', async (e) => {
    if (!confirmBox(`Envoyer l'e-mail à ${n} ${who}${n > 1 ? 's' : ''} ? Il part tout de suite.`)) return;
    e.target.disabled = true;
    try {
      const r = await api(`/jp/${jp.id}/${path}`, { method: 'POST', body: { n } });
      toast(`${r.sent} e-mail${r.sent > 1 ? 's' : ''} envoyé${r.sent > 1 ? 's' : ''}${r.skipped ? `, ${r.skipped} non envoyés` : ''}${r.failed ? `, ${r.failed} en échec` : ''}`, r.sent ? undefined : 'error');
    } catch (err) { toast(err.message, 'error'); }
    apresTab(box, jp);
  });
  mailButton('#ap-mail', 'fiches-mail', D.mail.n, 'étudiant');
  mailButton('#ap-mail-abs', 'absence-mail', D.mail.absence, 'absent');
  box.querySelector('#ap-csv')?.addEventListener('click', () => {
    const cols = [
      ...[...GENERAL_Q.stars, ...GENERAL_Q.choice, ...GENERAL_Q.texts].map(([k, l]) => [`Général : ${l}`, (r) => r.answers.general?.[k]]),
      ...D.ateliers.flatMap((a) => [...STATION_Q.stars, ...STATION_Q.choice, ...STATION_Q.texts].map(([k, l]) => [`${a.title || a.code} : ${l}`, (r) => (r.answers.stations?.[a.id]?.pas_fait ? 'pas fait' : r.answers.stations?.[a.id]?.[k])])),
      ...Object.entries(PROJET_Q).map(([k, [l]]) => [`Projet : ${l}`, (r) => r.answers.projet?.[k]]),
      ['Projet : moments', (r) => (r.answers.projet?.moments || []).join(', ')], [`Projet : ${PROJET_TEXTE}`, (r) => r.answers.projet?.texte],
    ];
    downloadCsv('retours-journee-procedure.csv', [['Créneau', ...cols.map(([l]) => l)], ...D.retours.map((r) => [slotName(r.slot_id), ...cols.map(([, f]) => f(r) ?? '')])]);
  });
}
