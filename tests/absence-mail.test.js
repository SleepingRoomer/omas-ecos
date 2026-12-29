// E-mail aux absents bloqués après une journée procédure
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { absenceMail, absenceTargets } from '../src/absence-mail.js';

test('destinataires : seulement les bloqués sans réponse, une seule fois', () => {
  const l = [{ id: 1, state: 'bloque' }, { id: 2, state: 'excuse' }, { id: 3, state: 'a_verifier' }, { id: 4, state: 'retour' }, { id: 5, state: 'bloque', justification: '{}' },
    { id: 6, state: 'bloque' }, { id: 7, state: 'bloque', email: '' }].map((x) => ({ email: 'a@exemple.org', ...x }));
  assert.deepEqual(absenceTargets(l, new Set(['jpp6'])).map((x) => x.id), [1]);
});

test('message : lien personnel, jour, prénom échappé, ton bienveillant', () => {
  const m = absenceMail({ p: { id: 7, first_name: '<b>Léa</b>', last_name: 'T', email: 'lea@exemple.org', code: 'ABCD2345' }, jp: { name: 'Journée procédure' }, url: 'https://ines.test', day: '2026-12-27' });
  assert.ok(m.html.includes('https://ines.test/#/?role=etudiant&amp;code=ABCD2345'));
  assert.ok(m.html.includes('&lt;b&gt;Léa') && !m.html.includes('<b>Léa'));
  assert.match(m.html, /dimanche 27 décembre/);
  assert.match(m.html, /Expliquer mon absence/);
  assert.doesNotMatch(m.html + m.subject, /\u2014|<img|undefined|inacceptable|en pause|quelques mots|Tu étais là/);
});
