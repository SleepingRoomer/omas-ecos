// E-mail d'un bénévole de journée procédure : poste, horaire et lieu
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { posteMail } from '../src/benevoles-jp.js';

const jp = { id: 1, name: 'Journées procédure' };
const p = { first_name: 'Test', last_name: 'Fictif', email: 'test@exemple.org' };
const mine = [{ s: { day: '2027-01-16', half: 'matin', start_time: '09:00' }, post: { name: 'Accueil' } }];

test('le lieu est dans l\'e-mail du bénévole placé, échappé', () => {
  const { html } = posteMail(jp, '12 rue <b>Exemple</b>, Paris', p, mine);
  assert.match(html, /Lieu/);
  assert.match(html, /12 rue &lt;b&gt;Exemple&lt;\/b&gt;, Paris/);
  assert.match(html, /Accueil/);
});

test('sans lieu renseigné, pas de ligne vide', () => assert.doesNotMatch(posteMail(jp, '', p, mine).html, /Lieu/));
