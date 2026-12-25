// E-mail d'un bénévole de journée procédure : poste, horaire et lieu
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { posteMail } from '../src/benevoles-jp.js';
import { cleanWhatsapp } from '../src/whatsapp-jp.js';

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

test('groupe WhatsApp : bouton dans l\'e-mail seulement si le lien est rempli', () => {
  const url = 'https://chat.whatsapp.com/AbCdEf123456GhIjKl';
  assert.ok(posteMail(jp, 'Paris', p, mine, url).html.includes(`href="${url}"`));
  assert.doesNotMatch(posteMail(jp, 'Paris', p, mine).html, /WhatsApp/);
});

test('lien WhatsApp : seules les invitations de groupe passent', () => {
  const ok = 'https://chat.whatsapp.com/AbCdEf123456GhIjKl';
  assert.equal(cleanWhatsapp(` ${ok}?mode=ac_t `), ok);
  assert.equal(cleanWhatsapp('chat.whatsapp.com/AbCdEf123456GhIjKl'), ok);
  assert.equal(cleanWhatsapp(''), '');
  for (const bad of ['https://exemple.org/AbCdEf123456', 'https://chat.whatsapp.com.exemple.org/AbCdEf123456', 'https://chat.whatsapp.com/', 'javascript:alert(1)', 'bonjour']) assert.equal(cleanWhatsapp(bad), null, bad);
});

test('ateliers et étages pour guider les groupes, seulement si un étage est rempli', () => {
  const ats = [{ code: 'P1', title: 'Suture', etage: 'Sous-sol (-1)' }, { code: 'P2', title: 'Otoscopie', etage: '1er étage' }];
  const { html } = posteMail(jp, 'Paris', p, mine, '', ats);
  assert.match(html, /1\. Suture<\/b> : Sous-sol \(-1\)<br><b>2\. Otoscopie<\/b> : 1er étage/);
  assert.doesNotMatch(posteMail(jp, 'Paris', p, mine, '', ats.map((a) => ({ ...a, etage: '' }))).html, /Ateliers/);
});
