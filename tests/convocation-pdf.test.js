import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convocationPdf, pdfText, pdfName, wrap, ecosConvocation, jpConvocation } from '../public/js/convocation-pdf.js';

const time = (t) => t.replace(':', ' h ');
const latin = (bytes) => Buffer.from(bytes).toString('latin1');
const JP = { participant: { first_name: 'Zoé', last_name: 'Exemple', group: null }, jp: { name: 'Journée fictive', place: 'Faculté (bât. A)', n_ateliers: 6, atelier_minutes: 20 }, slot: { day: '2027-01-16', start_time: '09:00', end: '12:00', convocation: '08:30' }, parcours: null, pauses: [] };

// chaque position annoncée dans la table doit tomber sur le bon objet, sinon certains lecteurs refusent le fichier
function checkXref(s) {
  const start = Number(s.match(/startxref\n(\d+)/)[1]);
  assert.equal(s.slice(start, start + 4), 'xref');
  const at = [...s.slice(start).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
  at.forEach((p, i) => assert.ok(s.slice(p).startsWith(`${i + 1} 0 obj`), `objet ${i + 1}`));
  for (const m of s.matchAll(/\/Length (\d+) >>\nstream\n/g)) assert.equal(s.slice(m.index + m[0].length + Number(m[1])).slice(0, 10), '\nendstream');
}

test('texte du PDF : accents gardés, emojis et accents rares retirés', () => {
  assert.equal(pdfText('Zoé Ç'), 'Zoé Ç');
  assert.equal(pdfText('🫀 ACR'), ' ACR');
  assert.equal(pdfText('Łukasz Nguyễn'), 'Lukasz Nguyen');
  assert.equal(pdfText('l’œuf'), 'l\x92\x9cuf');
});

test('les lignes trop longues sont coupées, même un mot seul', () => {
  assert.ok(wrap('un deux trois quatre cinq', 12, 60).length > 1);
  assert.equal(wrap('x'.repeat(300), 12, 100).join(''), 'x'.repeat(300));
  assert.deepEqual(wrap('a\n\nb', 12, 100), ['a', '', 'b']);
});

test('journée procédure : heure de convocation seule tant que le parcours n\'est pas publié', () => {
  const s = latin(convocationPdf(jpConvocation(JP, time, (c) => c)));
  checkXref(s);
  assert.match(s, /08 h 30/);
  assert.match(s, /16 janvier 2027/);
  assert.match(s, /Facult\xe9 \\\(b\xe2t\. A\\\)/);
  assert.doesNotMatch(s, /09 h 00|12 h 00|Ton parcours|Ton groupe|demi-heure/);
});

test('journée procédure : groupe, ateliers et pauses dans l\'ordre une fois publiés', () => {
  const R = { ...JP, participant: { ...JP.participant, group: 3 }, parcours: [{ start: '09:00', end: '09:20', code: 'P2', title: 'Sutures' }, { start: '09:50', end: '10:10', code: 'P1', title: 'ACR' }], pauses: [{ start: '09:25', end: '09:45', label: 'Pause' }] };
  const d = jpConvocation(R, time, (c) => c.slice(1));
  assert.deepEqual(d.steps.map((x) => x[1]), ['Atelier 2 : Sutures', 'Pause', 'Atelier 1 : ACR']);
  assert.match(latin(convocationPdf(d)), /Groupe 3/);
});

test('ECOS : parcours complet, QR code, et consignes longues sur plusieurs pages', () => {
  const steps = Array.from({ length: 10 }, (_, i) => ({ start: `09:${10 + i}`, end: `09:${11 + i}`, slot: `${i < 5 ? 'A' : 'B'}${(i % 5) + 1}`, room: `Salle ${i}` }));
  const C = { exam: { name: 'ECOS fictifs' }, candidate: { first_name: 'Zoé', last_name: 'Exemple', number: 'J1-S1-01' }, day: '2027-01-16', series: 1, seat: 1, place: 'Faculté', welcome: '', instructions: 'Consigne à lire avant de venir. '.repeat(300),
    schedule: { convocation: '08:30', start: '09:00', end: '11:00', pause: { start: '10:00', end: '10:10' }, debrief: { start: '11:00', end: '11:30' }, steps } };
  const s = latin(convocationPdf(ecosConvocation(C, [[true, false], [false, true]], time)));
  checkXref(s);
  assert.ok(Number(s.match(/\/Count (\d+)/)[1]) > 1);
  assert.match(s, /Page 1 sur/);
  for (const st of steps) assert.ok(s.includes(`Station ${st.slot}`));
  assert.doesNotThrow(() => convocationPdf(ecosConvocation({ ...C, schedule: { ...C.schedule, pause: null, debrief: null } }, null, time)));
});

test('nom du fichier sans accent ni espace', () => {
  assert.equal(pdfName('ecos', { last_name: 'Dé La Croix', first_name: 'Zoé' }), 'convocation-ecos-delacroix-zoe.pdf');
  assert.equal(pdfName('ecos', { last_name: 'Łuk', first_name: 'Ana' }), 'convocation-ecos-luk-ana.pdf');
});
