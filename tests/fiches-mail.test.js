// E-mail « les fiches sont disponibles » après une journée procédure
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fichesMail, fichesTargets } from '../src/fiches-mail.js';
import { FICHES } from '../src/fiches-data.js';

const p = { id: 7, first_name: '<b>Léa</b>', last_name: 'Test', email: 'lea@exemple.org', code: 'ABCD2345' };
const jp = { name: 'Journée procédure' };

test('destinataires : jamais un absent bloqué ou à décider, jamais deux fois', () => {
  const l = [{ id: 1, state: 'rendu', fiches: true }, { id: 2, state: 'retour' }, { id: 3, state: 'bloque' }, { id: 4, state: 'a_verifier' }, { id: 5, state: 'excuse', fiches: true },
    { id: 6, state: 'excuse', fiches: false }, { id: 7, state: 'retour' }, { id: 8, state: 'avant' }].map((x) => ({ email: 'a@exemple.org', ...x }));
  assert.deepEqual(fichesTargets(l, new Set(['jpp7|retour'])).map((x) => x.id), [1, 2, 5]);
  assert.equal(fichesTargets([{ id: 9, state: 'retour', email: '' }], new Set()).length, 0);
});

test('message : lien personnel, texte selon le retour, prénom échappé, sans tiret cadratin', () => {
  const a = fichesMail({ p, jp, url: 'https://ines.test', ouvert: true }), b = fichesMail({ p, jp, url: 'https://ines.test', ouvert: false });
  for (const m of [a, b]) {
    assert.ok(m.html.includes('https://ines.test/#/?role=etudiant&amp;code=ABCD2345'));
    assert.ok(m.html.includes('&lt;b&gt;Léa') && !m.html.includes('<b>Léa'));
    assert.doesNotMatch(m.html + m.subject, /\u2014|<img|undefined/);
    assert.ok(m.html.includes(`${FICHES.length} fiches`));
  }
  assert.match(a.html, /Merci d'avoir participé/);
  assert.doesNotMatch(fichesMail({ p: { ...p, state: 'excuse' }, jp, url: 'https://ines.test', ouvert: true }).html, /avoir participé/);
  assert.match(a.html, /Ouvrir mes fiches/);
  assert.match(b.html, /Donner mon retour/);
});
