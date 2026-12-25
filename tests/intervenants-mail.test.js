// E-mail d'un intervenant de journée procédure : atelier, horaire et lieu
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { atelierMail } from '../src/intervenants.js';

const jp = { id: 1, name: 'Journées procédure' };
const p = { first_name: 'Test', last_name: 'Fictif', email: 'test@exemple.org' };
const mine = [{ s: { day: '2027-01-16', half: 'matin', start_time: '09:00' }, a: { title: 'Suture cutanée', emoji: '🪡' } }];

test('le lieu est dans l\'e-mail de l\'intervenant placé, avec son atelier', () => {
  const { html } = atelierMail(jp, '12 rue Exemple, Paris', p, mine);
  assert.match(html, /Lieu/);
  assert.match(html, /12 rue Exemple, Paris/);
  assert.match(html, /Suture cutanée/);
});

test('sans lieu renseigné, pas de ligne vide', () => assert.doesNotMatch(atelierMail(jp, '', p, mine).html, /Lieu/));

test('groupe WhatsApp : bouton et phrase pour ceux qui y sont déjà, seulement si le lien est rempli', () => {
  const url = 'https://chat.whatsapp.com/AbCdEf123456GhIjKl';
  const { html } = atelierMail(jp, 'Paris', p, mine, url);
  assert.ok(html.includes(`href="${url}"`));
  assert.match(html, /Déjà dans le groupe WhatsApp/);
  assert.doesNotMatch(atelierMail(jp, 'Paris', p, mine).html, /WhatsApp/);
});
