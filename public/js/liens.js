// Lien court à partager (https://inesomas.fr/jp26) pour une page d'inscription : affichage, copie, création, retrait.
// Utilisé dans l'onglet Intervenants d'une journée procédure et dans l'onglet Bénévoles d'une session.
import { api, esc, toast, confirmBox } from './ui.js';

const host = () => location.host;
export const shortUrl = (slug) => `${location.origin}/${slug}`;

// target : « #/intervenant/3 » ; box : l'élément où dessiner ; o.placeholder : un exemple de mot ; o.onChange(slug|null)
// gardé en mémoire le temps de la page : un onglet redessiné souvent ne refait pas l'appel
const cache = new Map();
export async function shortLinkBox(box, target, o = {}) {
  let rows = cache.get(target);
  if (!rows) {
    try { rows = (await api(`/short-links?target=${encodeURIComponent(target)}`)).rows; } catch { rows = []; }
  }
  rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const draw = () => {
    cache.set(target, rows);
    box.innerHTML = `<div class="short-link">
      ${rows.map((r, i) => `<div class="row short-row"><span class="short-url">${esc(host())}/<b>${esc(r.slug)}</b></span>
        <button class="small" data-copy="${esc(r.slug)}">${i ? 'Copier' : 'Copier le lien court'}</button>
        <button class="small quiet danger" data-del="${esc(r.slug)}">Retirer</button>${i === 0 ? '<button class="small quiet" data-more>Autre lien court</button>' : ''}</div>`).join('')}
      <form class="row short-new" autocomplete="off" ${rows.length ? 'hidden' : ''}><label class="small muted" for="sl-${esc(target)}">${rows.length ? 'Autre lien court' : 'Lien court à partager'}</label>
        <span class="short-prefix">${esc(host())}/</span><input id="sl-${esc(target)}" name="slug" placeholder="${esc(o.placeholder || 'jp26')}" maxlength="40" pattern="[A-Za-z0-9][A-Za-z0-9-]{1,39}" style="max-width:150px">
        <button class="small">Créer</button></form></div>`;
    box.querySelector('[data-more]')?.addEventListener('click', (e) => { e.target.remove(); const fm = box.querySelector('form'); fm.hidden = false; fm.querySelector('input').focus(); });
    box.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
      await navigator.clipboard?.writeText(shortUrl(b.dataset.copy)).catch(() => {});
      toast(`Lien copié : ${host()}/${b.dataset.copy}`);
    }));
    box.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      if (!confirmBox(`Retirer ${host()}/${b.dataset.del} ? Ce lien ne mènera plus à l'inscription.`)) return;
      try { await api(`/short-links/${encodeURIComponent(b.dataset.del)}`, { method: 'DELETE' }); rows = rows.filter((r) => r.slug !== b.dataset.del); draw(); o.onChange?.(rows[0]?.slug || null); }
      catch (err) { toast(err.message, 'error'); }
    }));
    box.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const slug = String(new FormData(e.target).get('slug') || '').trim().toLowerCase();
      if (!slug) return;
      try {
        const r = await api(`/short-links/${encodeURIComponent(slug)}`, { method: 'PUT', body: { target } });
        rows = [r, ...rows.filter((x) => x.slug !== r.slug)]; draw(); o.onChange?.(r.slug);
        await navigator.clipboard?.writeText(shortUrl(r.slug)).catch(() => {});
        toast(`Lien créé et copié : ${host()}/${r.slug}`);
      } catch (err) { toast(err.message, 'error'); }
    });
  };
  draw();
  o.onChange?.(rows[0]?.slug || null);
}
