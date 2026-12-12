// Page « État du système » : migrations passées, e-mails, tâche planifiée, connexions
import { api, esc, toast, setTitle } from './ui.js';

const when = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }) : '–');
const sqlWhen = (s) => (s ? when(`${s.replace(' ', 'T')}Z`) : '–');
const pill = (ok, yes = 'OK', no = 'À faire') => `<span class="pill ${ok ? 'ok' : 'warn'}">${ok ? yes : no}</span>`;

export async function systemView(app) {
  setTitle('État du système');
  const S = await api('/system/status');
  const M = S.migrations; const C = S.cron; const E = S.mail;
  const last = C.last;
  const ago = last ? (Date.now() - new Date(last.at).getTime()) / 36e5 : null;
  const cronOk = ago !== null && ago < 26;
  app.innerHTML = `
    <h1>État du système</h1>
    <p class="lede">Ce qui doit tourner pour qu'INES fonctionne : la base, les e-mails, la tâche de la nuit. À regarder avant chaque session.</p>

    <div class="sys-grid">
      <div class="panel"><div class="row between"><h2 style="margin:0">Migrations de la base</h2>${pill(M.all_ok, 'Toutes passées', `${M.list.filter((m) => !m.ok).length} manquante(s)`)}</div>
        <p class="small muted">Chaque migration est vérifiée d'après les tables et colonnes qu'elle crée. Une migration manquante se colle dans la console D1 de Cloudflare, une instruction par ligne.</p>
        <table class="sys-table"><tbody>${M.list.map((m) => `<tr><td><code>${esc(m.name)}</code></td><td>${m.ok ? '<span class="pill ok">Passée</span>' : `<span class="pill ko">Manque : ${esc(m.missing.join(', '))}</span>`}</td></tr>`).join('')}</tbody></table>
        <p class="small muted" style="margin-top:10px">${M.tracked_by_wrangler === null ? 'Table d1_migrations absente : wrangler ne suit pas les migrations.'
    : M.tracked_by_wrangler.length ? `${M.tracked_by_wrangler.length} migration(s) suivie(s) par wrangler, jusqu'à ${esc(M.tracked_by_wrangler[M.tracked_by_wrangler.length - 1].name)}.` : 'La table d1_migrations de wrangler est vide : normal, les migrations ont été collées à la main.'}</p></div>

      <div class="panel"><div class="row between"><h2 style="margin:0">E-mails (Brevo)</h2>${pill(E.ready, 'Configurés', 'Non configurés')}</div>
        ${E.ready ? `<p class="small">Expéditeur : <strong>${esc(E.from_name)}</strong> &lt;${esc(E.from)}&gt;${E.reply_to ? `, réponses vers ${esc(E.reply_to)}` : ''}.</p>`
    : `<p class="alert warn">Il manque ${E.missing.map((k) => `<code>${k}</code>`).join(' et ')} dans les variables du Worker (Cloudflare, Paramètres, Variables et secrets). Tant que c'est vide, rien ne part et le site fonctionne quand même.</p>`}
        <p class="small muted">30 derniers jours : ${E.sent_30d ?? '–'} envoyé(s), ${E.failed_30d ?? '–'} en échec. Dernier message : ${E.last ? `${sqlWhen(E.last.created_at)}, ${esc(E.last.status)}${E.last.error ? ` (${esc(E.last.error)})` : ''}` : 'aucun'}.</p>
        ${E.auto ? `<p class="small muted">Envois automatiques : ${Object.entries(E.auto).map(([k, v]) => `${esc(k.replace('auto_', ''))} ${v ? 'oui' : 'non'}`).join(', ')}. Réglages dans <a href="#/admin/communication">Communication</a>.</p>` : ''}
        <h3>Secrets du Worker</h3>
        <table class="sys-table"><tbody>${Object.entries(S.secrets).map(([k, v]) => `<tr><td><code>${k}</code></td><td>${v ? '<span class="pill ok">Présent</span>' : `<span class="pill ${['MAIL_FROM_NAME', 'SITE_URL'].includes(k) ? '' : 'warn'}">Absent${k === 'MAIL_FROM_NAME' ? ' (nom par défaut)' : k === 'SITE_URL' ? ' (adresse mémorisée à la connexion)' : ''}</span>`}</td></tr>`).join('')}</tbody></table></div>

      <div class="panel"><div class="row between"><h2 style="margin:0">Tâche de la nuit</h2>${pill(cronOk, 'Tourne', last ? 'En retard' : 'Jamais vue')}</div>
        <p class="small muted">${esc(C.schedule)}. Elle envoie les rappels de la veille aux étudiants et aux bénévoles, puis purge les connexions expirées.</p>
        ${last ? `<p class="small">Dernière exécution : <strong>${when(last.at)}</strong>${last.ms ? ` (${last.ms} ms)` : ''}.
          ${last.reminders ? `Rappels : ${last.reminders.off ? 'désactivés' : `${last.reminders.sent ?? 0} envoyé(s), ${last.reminders.skipped ?? 0} ignoré(s), ${last.reminders.failed ?? 0} en échec`}.` : ''}
          ${last.purge ? `Purge : ${last.purge.sessions} connexion(s), ${last.purge.failures} tentative(s).` : ''}
          ${last.error ? `<br><span class="pill ko">Erreur</span> ${esc(last.error)}` : ''}</p>`
    : '<p class="alert info">Aucune exécution enregistrée pour l\'instant : la première trace apparaîtra après le prochain passage (ou lance-la à la main ci-dessous).</p>'}
        <p class="small muted">Prochaine exécution prévue : ${when(C.next)}.${C.hourly ? ` Passage horaire de la liste d'attente : ${when(C.hourly.at)}${C.hourly.waitlist?.expired ? `, ${C.hourly.waitlist.expired} offre(s) expirée(s), ${C.hourly.waitlist.offered} reproposée(s)` : ''}${C.hourly.error ? `, erreur : ${esc(C.hourly.error)}` : ''}.` : ''}</p>
        <div class="row"><button class="small" id="run">Lancer maintenant</button><span class="small muted">Les rappels déjà envoyés ne repartent pas : le journal des e-mails fait foi.</span></div></div>

      <div class="panel"><div class="row between"><h2 style="margin:0">Sauvegarde hebdomadaire</h2>${S.backup?.configured ? pill(!!S.backup.last && (Date.now() - Date.parse(`${S.backup.last}T12:00:00Z`)) / 864e5 < 9, 'À jour', S.backup.last ? 'En retard' : 'Jamais faite') : '<span class="pill">Pas activée</span>'}</div>
        ${S.backup?.configured ? `<p class="small">Dernière sauvegarde : <strong>${S.backup.last ? esc(S.backup.last) : 'aucune'}</strong>${S.backup.last ? `, ${S.backup.files.length} fichier(s), ${Math.round(S.backup.files.reduce((a, f) => a + f.size, 0) / 1024)} Ko` : ''}. ${S.backup.weeks} semaine(s) gardée(s) sur huit.</p>
          <p class="small muted">Chaque dimanche soir : un fichier par session en cours ou récente (réimportable depuis la liste des sessions) et l'annuaire des organisateurs, dans le bucket R2. Les images des stations n'y sont pas.</p>
          <button class="small" id="backup">Sauvegarder maintenant</button>`
    : `<p class="small">Pas activée, et ce n'est pas indispensable : Cloudflare garde déjà sept jours d'historique de la base (Time Travel). Pense au bouton « Télécharger la sauvegarde » (Réglages de la session) à la fin de chaque week-end, et range le fichier dans un dossier partagé restreint.</p>`}</div>

      <div class="panel"><div class="row between"><h2 style="margin:0">Vidéos des stations</h2>${S.media?.configured ? '<span class="pill ok">Activé</span>' : '<span class="pill">Pas activé</span>'}</div>
        ${S.media?.configured ? `<p class="small">${S.media.videos ?? 0} vidéo(s), ${(S.media.bytes || 0) < 1048576 ? `${Math.round((S.media.bytes || 0) / 1024)} Ko` : `${Math.round(S.media.bytes / 1048576)} Mo`} dans le bucket R2 « omas-ecos-videos » (10 Go gratuits).</p>
          <p class="small muted">Une vidéo retirée d'une station est effacée la nuit suivante, sauf si une autre station (reprise depuis la banque) l'utilise encore.</p>`
    : '<p class="small">Pour joindre des vidéos aux stations : créer le bucket R2 « omas-ecos-videos » dans Cloudflare, coller la migration 0016 dans la console D1, puis redéployer.</p>'}</div>

      <div class="panel" id="rgpd"><h2 style="margin:0">Données personnelles</h2><p class="small muted">Chargement…</p></div>

      <div class="panel"><div class="row between"><h2 style="margin:0">Connexions</h2>${pill(!S.sessions.expired, 'Propre', `${S.sessions.expired} expirée(s)`)}</div>
        <p class="small">${S.sessions.total ?? '–'} connexion(s) en base, dont ${S.sessions.expired ?? '–'} expirée(s). ${S.sessions.failures_24h ?? 0} tentative(s) de connexion ratée(s) depuis 24 h.</p>
        <p class="small muted">Chaque connexion (étudiant, évaluateur, organisateur) laisse une ligne qui expire d'elle-même : la tâche de la nuit la supprime ensuite.</p>
        <button class="small" id="purge">Purger maintenant</button></div>
    </div>
    <p class="small muted" style="margin-top:18px">État relevé le ${when(S.now)}.</p>`;
  rgpdPanel(app.querySelector('#rgpd'));
  app.querySelector('#purge').addEventListener('click', async () => {
    try { const r = await api('/system/purge', { method: 'POST' }); toast(`${r.sessions} connexion(s) et ${r.failures} tentative(s) supprimées`); systemView(app); } catch (err) { toast(err.message, 'error'); }
  });
  app.querySelector('#backup')?.addEventListener('click', async () => {
    try { const r = await api('/system/backup', { method: 'POST' }); toast(`${r.files} fichier(s) sauvegardé(s)`); systemView(app); } catch (err) { toast(err.message, 'error'); }
  });
  app.querySelector('#run').addEventListener('click', async () => {
    try { const r = await api('/system/run-nightly', { method: 'POST' }); toast(r.error ? `Terminé avec une erreur : ${r.error}` : 'Tâche exécutée', r.error ? 'error' : 'ok'); systemView(app); } catch (err) { toast(err.message, 'error'); }
  });
}

// Durées de conservation, sessions à anonymiser, fiches de bénévoles à effacer
async function rgpdPanel(box) {
  const R = await api('/rgpd').catch(() => null);
  if (!R) { box.remove(); return; }
  const S = R.settings;
  const late = R.to_anonymize;
  const num = (k, label, unit, min, max) => `<div><label for="r-${k}" style="margin-top:0">${label}</label><div class="row" style="flex-wrap:nowrap"><input id="r-${k}" type="number" min="${min}" max="${max}" value="${S[k]}" data-r="${k}" style="max-width:90px"><span class="small">${unit}</span></div></div>`;
  box.innerHTML = `<div class="row between"><h2 style="margin:0">Données personnelles</h2>${late.length ? `<span class="pill warn">${late.length} session${late.length > 1 ? 's' : ''} à anonymiser</span>` : '<span class="pill ok">À jour</span>'}</div>
    ${late.length ? `<p class="small">Terminées depuis plus de ${S.anonymize_months} mois et pas encore anonymisées : ${late.map((e) => `<a href="#/admin/session/${e.id}/reglages">${esc(e.name)}</a> (${e.n} inscrits)`).join(', ')}. L'anonymisation se fait dans les Réglages de la session, en bas de page.</p>` : '<p class="small">Aucune session ancienne à anonymiser.</p>'}
    <p class="small">Bénévoles et évaluateurs : ${R.volunteers.total} fiche(s), dont ${R.volunteers.erased} effacée(s)${R.volunteers.due ? `, <strong>${R.volunteers.due} à effacer</strong> à la prochaine purge` : ''}.${R.last_purge ? ` Dernière purge : ${R.last_purge.volunteers} fiche(s), ${R.last_purge.mail_log} adresse(s) du journal, ${R.last_purge.waitlist} ligne(s) de liste d'attente.` : ''}</p>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:8px">
      ${num('anonymize_months', 'Rappel d\'anonymisation', 'mois', 1, 24)}${num('volunteer_years', 'Fiches bénévoles', 'ans', 1, 5)}
      ${num('waitlist_days', 'Liste d\'attente', 'jours', 7, 365)}${num('mail_log_months', 'Adresses du journal', 'mois', 3, 36)}</div>
    <div class="row" style="margin-top:10px"><button class="small primary" id="r-save">Enregistrer les durées</button><button class="small quiet" id="r-purge">Purger maintenant</button>
      <a class="small" href="#/confidentialite" target="_blank">Page publique « Données personnelles »</a></div>
    <p class="small muted">La purge passe chaque soir avec la tâche planifiée. Les durées s'affichent telles quelles sur la page publique.</p>`;
  box.querySelector('#r-save').addEventListener('click', async () => {
    const body = Object.fromEntries([...box.querySelectorAll('[data-r]')].map((i) => [i.dataset.r, Number(i.value)]));
    try { await api('/rgpd', { method: 'PUT', body }); toast('Durées enregistrées'); rgpdPanel(box); } catch (err) { toast(err.message, 'error'); }
  });
  box.querySelector('#r-purge').addEventListener('click', async () => {
    if (!window.confirm('Lancer la purge maintenant ? Les fiches de bénévoles trop anciennes sont effacées définitivement.')) return;
    try { const r = await api('/rgpd/purge', { method: 'POST' }); toast(`${r.volunteers} fiche(s), ${r.mail_log} adresse(s), ${r.waitlist} ligne(s) de liste d'attente`); rgpdPanel(box); } catch (err) { toast(err.message, 'error'); }
  });
}
