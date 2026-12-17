import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanSlug, linkPage, TARGET_RE } from '../src/links.js';

test('mot du lien court : minuscules, chiffres, tirets, mots réservés refusés', () => {
  assert.equal(cleanSlug('JP26'), 'jp26');
  assert.equal(cleanSlug('/jp-decembre/'), 'jp-decembre');
  for (const bad of ['a', 'api', 'img', 'jp 26', 'jp_26', '-jp', 'é26', 'x'.repeat(41)]) assert.equal(cleanSlug(bad), null, bad);
});

test('seules les pages d\'inscription peuvent être visées', () => {
  assert.ok(TARGET_RE.test('#/intervenant/3'));
  assert.ok(TARGET_RE.test('#/evaluateur/12'));
  assert.ok(TARGET_RE.test('#/benevole/1'));
  assert.ok(TARGET_RE.test('#/benevole-jp/4'));
  assert.ok(!TARGET_RE.test('#/benevole-jp/'));
  assert.ok(!TARGET_RE.test('https://ailleurs.example/'));
  assert.ok(!TARGET_RE.test('#/admin/session/1'));
});

test('la page du lien court porte l\'aperçu et renvoie vers INES', async () => {
  const r = linkPage('https://inesomas.fr', 'jp26', { target: '#/intervenant/3', title: 'Intervenir <aux> "JP"', description: 'Deux minutes' });
  const html = await r.text();
  assert.match(html, /og:image" content="https:\/\/inesomas\.fr\/img\/partage\.png"/);
  assert.match(html, /url=\/#\/intervenant\/3/);
  assert.match(html, /Intervenir &lt;aux&gt; &quot;JP&quot;/);
  assert.match(r.headers.get('content-security-policy'), /default-src 'none'/);
});
