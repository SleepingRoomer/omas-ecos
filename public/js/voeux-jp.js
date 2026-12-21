// Vœux de créneau d'une journée procédure : panneau des organisateurs (onglet Inscrits) et formulaire de l'inscrit
import { api, esc, toast, frDate, confirmBox } from './ui.js';
import { WISH_LEVELS } from './planning-shared.js';
import { cleanWishRules, jpWishesOpen, jpCapacity, checkJpWishes } from './jp-shared.js';
import { solve } from './matching.js';

const hm = (t) => String(t || '').replace(':', ' h ');
const slotName = (s) => `${frDate(s.day)}, ${hm(s.start_time)}`;
const localInput = (iso) => { if (!iso) return ''; const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
const parse = (t) => { try { return JSON.parse(t || 'null'); } catch { return null; } };
const when = (sql) => new Date(`${sql.replace(' ', 'T')}Z`).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const many = (n, one, plural) => `${n} ${n > 1 ? plural : one}`;

// ---------- organisateurs ----------
export async function wishesPanel(root, jp, slots, active, reload) {
  const [V, plan] = await Promise.all([api(`/jp/${jp.id}/voeux`), api(`/jp/${jp.id}/plan`)]);
  if (V.missing_migration) {
    root.innerHTML = '<div class="panel"><h2>Vœux de créneau</h2><p class="alert warn">Il reste à coller la migration 0018 dans la console D1 (voir État du système) avant de pouvoir ouvrir les vœux.</p></div>';
    return;
  }
  const R = V.rules || cleanWishRules({});
  const open = jpWishesOpen(R);
  const cap = jpCapacity(R, active.length, slots.length);
  const people = active.map((p) => ({ id: p.id, given: !!p.wishes_at, w: checkJpWishes(slots, R, parse(p.wishes)).wishes }));
  const given = people.filter((p) => p.given);
  const placed = active.filter((p) => p.slot_id).length;
  const count = (s, v) => given.filter((p) => p.w[s.id] === v).length;
  const state = !V.rules ? 'Pas encore ouverts' : R.published ? 'Créneaux publiés' : open ? 'Vœux ouverts' : 'Vœux fermés, attribution à faire';
  const short = cap * slots.length < active.length;
  root.innerHTML = `<details class="panel" ${R.published ? '' : 'open'}><summary style="cursor:pointer"><strong>Vœux de créneau</strong>
      <span class="pill ${R.published ? 'ok' : 'warn'}" style="margin-left:8px">${state}</span></summary>
    <p class="small muted">Chaque inscrit indique pour chaque créneau s'il est idéal, possible ou impossible. L'attribution évite les impossibles, donne un créneau idéal au plus grand nombre et tire au sort les égalités. L'ordre de réponse ne compte pas.</p>
    <h3>Ce que voient les inscrits</h3>
    ${jp.place ? `<p class="small"><strong>Lieu :</strong> ${esc(jp.place)} (<a href="#/admin/jp/${jp.id}/reglages">modifier</a>)</p>`
    : `<p class="alert warn">Aucun lieu indiqué : ajoute au moins la ville dans <a href="#/admin/jp/${jp.id}/reglages">Réglages</a> avant d'écrire aux inscrits.</p>`}
    <p class="small"><strong>Convocations</strong>, 30 min avant le début : ${plan.slots.map((s) => `${esc(frDate(s.day))} à ${hm(s.convocation)}`).join(' ; ')}.</p>
    <p class="small"><strong>${many(plan.ateliers.length, 'atelier actif', 'ateliers actifs')}</strong> de ${jp.atelier_minutes} min (à cocher dans l'onglet <a href="#/admin/jp/${jp.id}/ateliers">Ateliers</a>). Pour vous seulement, les horaires des ateliers : ${plan.slots.map((s) => `${esc(frDate(s.day))} ${hm(s.start_time)} à ${hm(s.end)}`).join(' ; ')}.</p>
    <h3>1. Ouvrir les vœux</h3>
    <div class="row" style="align-items:flex-end;gap:14px">
      <div><label for="v-until" style="margin-top:0">Jusqu'au</label><input id="v-until" type="datetime-local" value="${esc(localInput(R.until))}"></div>
      <div style="max-width:150px"><label for="v-min" style="margin-top:0">Créneaux possibles, au moins</label><input id="v-min" type="number" min="1" max="${slots.length}" value="${R.min}"></div>
      <div style="max-width:150px"><label for="v-max" style="margin-top:0">Créneaux idéaux, au plus</label><input id="v-max" type="number" min="0" value="${R.max_ideal}"></div>
      <div style="max-width:150px"><label for="v-cap" style="margin-top:0">Places par créneau</label><input id="v-cap" type="number" min="1" value="${R.capacity || ''}" placeholder="${cap} (égal)"></div>
      ${R.published ? '' : `<button class="small" id="v-save">Enregistrer</button>
      ${open ? '<button class="small" id="v-close">Fermer les vœux</button>' : '<button class="primary" id="v-open">Ouvrir les vœux</button>'}`}
    </div>
    ${R.published ? '' : `<label class="check" style="margin-top:12px"><input type="checkbox" id="v-auto" ${R.auto_invite === false || (open && !R.auto_invite) ? '' : 'checked'}>
      <span><strong>Envoyer automatiquement son code à chaque inscrit</strong><br><span class="small muted">Par e-mail, avec le lien vers ses vœux : à l'ouverture, puis à chaque inscrit ajouté tant que les vœux sont ouverts. Une seule fois par personne.${V.mail_ready ? '' : ' Les e-mails ne sont pas configurés : rien ne partira.'}</span></span></label>`}
    ${short ? `<p class="alert warn">${active.length} inscrits pour ${cap * slots.length} places : augmente les places par créneau ou ajoute un créneau.</p>` : ''}
    ${open ? `<h3>2. Prévenir les inscrits</h3>
      ${V.mail_ready ? '' : '<p class="alert warn">Les e-mails ne sont pas configurés : rien ne partira. Tu peux exporter les codes et liens plus bas.</p>'}
      <div class="row"><button class="primary" data-mail="invitation" ${V.pending.invitation ? '' : 'disabled'}>${V.pending.invitation ? `Envoyer le lien à ${many(V.pending.invitation, 'inscrit', 'inscrits')}` : 'Tout le monde a reçu son lien'}</button>
        <button data-mail="relance" ${V.pending.relance ? '' : 'disabled'}>Relancer les ${V.pending.relance} sans réponse</button></div>
      ${V.last_reminder ? `<p class="small muted">Dernière relance le ${esc(when(V.last_reminder))}.</p>` : ''}` : ''}
    ${V.rules ? `<h3>Réponses</h3>
    <div class="facts" style="margin:12px 0"><div><div class="v">${given.length}<span class="faint"> / ${active.length}</span></div><div class="l">ont donné leurs vœux (les autres sont placés n'importe où)</div></div></div>
    <div class="table-wrap"><table class="small"><thead><tr><th>Créneau</th><th class="num">Idéal</th><th class="num">Possible</th><th class="num">Impossible</th><th class="num">Places</th></tr></thead><tbody>
      ${slots.map((s) => `<tr><td>${esc(slotName(s))}</td><td class="num"><strong>${count(s, 2)}</strong></td><td class="num">${count(s, 1)}</td><td class="num">${count(s, 0)}</td><td class="num">${cap}</td></tr>`).join('')}</tbody></table></div>
    <h3>${open ? '3' : '2'}. Attribuer et publier</h3>
    ${R.published ? `<div class="row"><button class="primary" data-mail="creneau" ${V.pending.creneau ? '' : 'disabled'}>${V.pending.creneau ? `Annoncer son créneau à ${many(V.pending.creneau, 'inscrit', 'inscrits')}` : 'Chacun a reçu son créneau'}</button>
        <button class="small quiet" id="v-hide">Masquer les créneaux pour refaire une attribution</button></div>`
      : open ? '<p class="small muted">L\'attribution se calcule une fois les vœux fermés, à la date limite ou avec le bouton « Fermer les vœux ».</p>'
        : `<div class="row"><button class="primary" id="v-run">Calculer l'attribution</button><button id="v-publish" ${placed ? '' : 'disabled'}>Publier les créneaux</button></div>
      <p class="small muted">Les inscrits ne voient pas leur créneau tant que tu ne publies pas.</p>`}
    <div id="v-preview"></div>` : ''}</details>`;

  const $ = (s) => root.querySelector(s);
  const put = async (body, msg) => {
    root.querySelectorAll('button').forEach((b) => { b.disabled = true; }); // un double clic enverrait deux fois les codes
    try {
      const { mail: m } = await api(`/jp/${jp.id}/voeux`, { method: 'PUT', body });
      const bad = m && (m.failed || m.error);
      toast(`${msg}${m?.sent ? `, ${many(m.sent, 'code envoyé', 'codes envoyés')}` : ''}${bad ? ', mais des e-mails ne sont pas partis : utilise le bouton d\'envoi' : ''}`, bad ? 'error' : undefined);
    } catch (e) { toast(e.message, 'error'); }
    reload();
  };
  // Avant tout envoi automatique, on annonce combien d'e-mails partent
  const autoOk = () => {
    if (!$('#v-auto').checked || !V.mail_ready || !V.pending.auto) return true;
    return confirmBox(`${many(V.pending.auto, 'inscrit va', 'inscrits vont')} recevoir tout de suite son code par e-mail. Chacun ne le reçoit qu'une fois : vérifie les créneaux, les ateliers et la date limite.${jp.place ? '' : '\n\nAttention : aucun lieu n\'est indiqué.'}\n\nEnvoyer ?`);
  };
  const fields = () => ({ until: $('#v-until').value ? new Date($('#v-until').value).toISOString() : '', min: $('#v-min').value, max_ideal: $('#v-max').value, capacity: $('#v-cap').value, auto_invite: $('#v-auto').checked });
  $('#v-save')?.addEventListener('click', () => { if (!open || autoOk()) put(fields(), 'Réglages enregistrés'); });
  $('#v-open')?.addEventListener('click', () => {
    if (!$('#v-until').value) { toast('Choisis une date limite', 'error'); return; }
    if (autoOk()) put({ ...fields(), open: true }, 'Vœux ouverts');
  });
  $('#v-close')?.addEventListener('click', () => { if (confirmBox('Fermer les vœux maintenant ? Les inscrits ne pourront plus répondre.')) put({ open: false }, 'Vœux fermés'); });
  $('#v-hide')?.addEventListener('click', () => { if (confirmBox('Masquer les créneaux ? Les inscrits ne verront plus le leur tant que tu ne republies pas.')) put({ published: false }, 'Créneaux masqués'); });
  $('#v-publish')?.addEventListener('click', () => {
    const left = active.length - placed;
    if (confirmBox(`Publier les créneaux ? Chaque inscrit verra le sien.${left ? ` Attention : ${left} sans créneau.` : ''}`)) put({ published: true }, 'Créneaux publiés');
  });
  root.querySelectorAll('[data-mail]').forEach((b) => b.addEventListener('click', async () => {
    const kind = b.dataset.mail;
    if (!confirmBox(`Envoyer cet e-mail à ${many(V.pending[kind], 'inscrit', 'inscrits')} ?`)) return;
    b.disabled = true;
    try {
      const r = await api(`/jp/${jp.id}/voeux/mail`, { method: 'POST', body: { kind } });
      toast(`${many(r.sent, 'e-mail envoyé', 'e-mails envoyés')}${r.skipped ? `, ${r.skipped} non envoyés` : ''}${r.failed ? `, ${r.failed} en échec` : ''}`, r.sent ? undefined : 'error');
      reload();
    } catch (e) { b.disabled = false; toast(e.message, 'error'); }
  }));
  $('#v-run')?.addEventListener('click', () => {
    const seed = Math.floor(Math.random() * 90000) + 10000;
    const { result, stats } = solve(slots.map((s) => String(s.id)), people, cap, seed);
    const name = (id) => { const p = active.find((x) => x.id === id); return esc(`${p.first_name} ${p.last_name}`); };
    const bad = people.filter((p) => result.has(p.id) && p.w[result.get(p.id)] === 0);
    const out = people.filter((p) => !result.has(p.id));
    $('#v-preview').innerHTML = `<div class="panel" style="margin-top:12px"><h3 style="margin-top:0">Tirage n° ${seed}</h3>
      <div class="facts" style="margin:8px 0"><div><div class="v">${stats.placed}<span class="faint"> / ${stats.total}</span></div><div class="l">placés</div></div>
        <div><div class="v">${stats.ideal}</div><div class="l">sur un créneau idéal (${stats.idealWanted} en avaient indiqué)</div></div>
        <div><div class="v">${stats.possible}</div><div class="l">sur un créneau possible</div></div>
        <div><div class="v">${stats.impossible}</div><div class="l">sur un créneau impossible</div></div></div>
      <p class="small">${slots.map((s) => `${esc(slotName(s))} : <strong>${[...result.values()].filter((k) => k === String(s.id)).length}</strong>`).join('<br>')}</p>
      ${bad.length ? `<p class="alert warn">Sur un créneau impossible : ${bad.map((p) => name(p.id)).join(', ')}. Augmente les places par créneau pour l'éviter.</p>` : ''}
      ${out.length ? `<p class="alert warn">Sans place : ${out.map((p) => name(p.id)).join(', ')}. Augmente les places par créneau.</p>` : ''}
      <p class="small muted">Appliquer remplace les créneaux et les groupes actuels.</p>
      <button class="primary" id="v-apply" ${out.length ? 'disabled' : ''}>Appliquer ce tirage</button></div>`;
    $('#v-apply').addEventListener('click', async () => {
      if (!confirmBox('Appliquer ce tirage ? Les créneaux et les groupes actuels sont remplacés.')) return;
      const places = {};
      for (const [id, k] of result) (places[k] ??= []).push(id);
      try { const r = await api(`/jp/${jp.id}/voeux/apply`, { method: 'POST', body: { places } }); toast(`${r.placed} inscrits placés. Vérifie, puis publie.`); reload(); } catch (e) { toast(e.message, 'error'); }
    });
  });
}

// ---------- espace de l'inscrit ----------
// Le principe, la modification des vœux et la suite : même texte avant et après la date limite
const wishHelp = (W, until, open) => `<details class="guide" ${open ? 'open' : ''}><summary><span><strong>Comment ça marche ?</strong><span class="small muted">Répondre, changer d'avis, et la suite</span></span></summary>
  <div class="fold">
    <p><strong>Répondre.</strong> « Idéal » : le créneau que tu préfères. « Possible » : tu peux venir. « Impossible » : tu as une vraie contrainte (cours, stage, garde). Plus tu laisses de créneaux possibles, plus il est facile de placer tout le monde.</p>
    <p><strong>Changer tes vœux.</strong> Autant de fois que tu veux${until ? ` jusqu'au ${esc(until)}` : ' tant que les vœux sont ouverts'} : reviens ici avec le même lien ou le même code, modifie, puis enregistre. Seul ton dernier enregistrement compte, et répondre en premier ne donne pas d'avantage. Ensuite, les vœux ne sont plus modifiables.</p>
    <p><strong>L'attribution.</strong> On évite au mieux tes impossibles et on donne un créneau idéal au plus grand nombre ; un tirage au sort départage les égalités. Un vœu n'est donc pas une garantie. Sans réponse, tu es placé sur n'importe quel créneau.</p>
    <p style="margin-bottom:0"><strong>Après.</strong> Ton créneau s'affiche ici une fois publié. Si tu as un vrai empêchement à ce moment-là, tu peux échanger ton créneau avec un autre inscrit depuis cet espace, quand les échanges sont ouverts. Sinon, réponds vite à l'e-mail des organisateurs : ils cherchent une solution selon les places restantes.</p>
  </div></details>`;

export function wishForm(root, W, jp = {}) {
  const draft = { ...W.mine };
  if (!W.open) {
    root.innerHTML = `<div class="panel"><h2 style="margin-top:0">Ton créneau</h2><p>${W.published ? 'Ton créneau n\'est pas encore fixé : écris aux organisateurs si rien ne change d\'ici quelques jours.'
      : `${W.saved_at ? 'Tes vœux sont enregistrés. ' : ''}Les organisateurs préparent l'attribution : ton créneau s'affichera ici dès qu'il sera publié.`}</p></div>${W.published ? '' : wishHelp(W, null, false)}`;
    return;
  }
  let help = false; // garde l'explication ouverte ou fermée quand le formulaire se redessine
  const until = W.until ? new Date(W.until).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : null;
  const draw = () => {
    const c = checkJpWishes(W.slots, W, draft);
    const byDay = {};
    W.slots.forEach((s) => { (byDay[s.day] ??= []).push(s); });
    root.innerHTML = `<h2>Tes vœux de créneau</h2><div class="panel">
      <p style="margin-top:0">Ta place est réservée. Dis-nous, pour chaque créneau, s'il est <strong>idéal</strong>, <strong>possible</strong> ou <strong>impossible</strong> pour toi.${until ? ` Tu peux changer d'avis jusqu'au <strong>${esc(until)}</strong>.` : ''}</p>
      ${jp.n_ateliers ? `<p>Tu viens pour <strong>un seul créneau</strong>, pendant lequel tu fais ${jp.n_ateliers > 1 ? `les <strong>${jp.n_ateliers} ateliers</strong>` : 'l\'atelier'} (${jp.atelier_minutes} min chacun).</p>` : ''}
      ${wishHelp(W, until, help)}
      ${Object.entries(byDay).map(([d, list]) => `<h3>${esc(frDate(d))}</h3>${list.map((s) => `<div class="wish-row"><div><strong>${s.start_time < '12:00' ? 'Matin' : 'Après-midi'}</strong> <span class="small muted">convocation à ${hm(s.convocation)}</span></div>
        <div class="wish-seg" role="radiogroup" aria-label="${esc(slotName(s))}">${WISH_LEVELS.map((l) => `<button type="button" role="radio" aria-checked="${draft[s.id] === l.v}" class="${draft[s.id] === l.v ? `on w${l.v}` : ''}" data-key="${s.id}" data-v="${l.v}">${l.l}</button>`).join('')}</div></div>`).join('')}`).join('')}
      ${c.errors.map((e) => `<p class="alert warn">${esc(e)}</p>`).join('')}
      <div class="row" style="margin-top:16px"><button class="primary" id="wish-save" ${c.errors.length ? 'disabled' : ''}>${W.saved_at ? 'Mettre à jour mes vœux' : 'Enregistrer mes vœux'}</button>
        <span class="small muted">Au moins ${c.min} en idéal ou possible${W.max_ideal ? `, au plus ${W.max_ideal} en idéal` : ''}.</span></div>
      <p class="small ${W.saved_at ? 'muted' : ''}" style="margin-bottom:0">${W.saved_at ? `Enregistrés le ${esc(when(W.saved_at))}.` : 'Sans vœux enregistrés, tu seras placé sur n\'importe quel créneau.'}</p></div>`;
    root.querySelector('details.guide').addEventListener('toggle', (e) => { help = e.target.open; });
    root.querySelectorAll('.wish-seg button').forEach((b) => b.addEventListener('click', () => {
      draft[b.dataset.key] = Number(b.dataset.v); draw();
      root.querySelector(`[data-key="${b.dataset.key}"][data-v="${b.dataset.v}"]`).focus({ preventScroll: true });
    }));
    root.querySelector('#wish-save').addEventListener('click', async () => {
      try { await api('/me/journee/voeux', { method: 'POST', body: { wishes: draft } }); toast('Vœux enregistrés'); W.saved_at = new Date().toISOString().slice(0, 19).replace('T', ' '); draw(); } catch (e) { toast(e.message, 'error'); }
    });
  };
  draw();
}
