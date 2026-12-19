// Journées procédure : heures saisies à la main, rotation des groupes et pauses prière
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTime, tidySlots, cleanBreaks, rotation } from '../public/js/jp-shared.js';

const starts = (r) => r.turns.map((t) => t.start);

test('heures tapées à la main', () => {
  for (const v of ['14', '14h', '14H', '14h00', '14 h 00', '14:00', '14.00', ' 14:00 ']) assert.equal(parseTime(v), '14:00', v);
  assert.equal(parseTime('9:05'), '09:05');
  for (const v of ['', null, 'midi', '25:00', '14:75', '14:5']) assert.equal(parseTime(v), null, String(v));
});

test('un créneau saisi « 14h » donne une rotation qui commence à 14 h', () => {
  const r = rotation(7, '14h', 20, 5);
  assert.equal(r.convocation, '13:45');
  assert.deepEqual(starts(r), ['14:00', '14:25', '14:50', '15:15', '15:40', '16:05', '16:30']);
  assert.equal(r.end, '16:50');
  assert.deepEqual(r.pauses, []);
});

test('créneaux remis en ordre, « 9h » avant « 14h »', () => {
  assert.deepEqual(tidySlots([{ day: '2026-01-10', start_time: '14h' }, { day: '2026-01-10', start_time: '9h' }]).map((s) => s.start_time), ['09:00', '14:00']);
});

test('la pause attend la fin de l\'atelier en cours et décale la suite', () => {
  const r = rotation(7, '14:00', 20, 5, [{ label: 'Asr', time: '14:40', minutes: 15 }]);
  assert.deepEqual(r.pauses, [{ label: 'Asr', after: 2, start: '14:45', end: '15:00' }]);
  assert.deepEqual(starts(r), ['14:00', '14:25', '15:00', '15:25', '15:50', '16:15', '16:40']);
  assert.equal(r.end, '17:00');
});

test('jamais avant l\'heure, même entre deux ateliers', () => {
  const r = rotation(3, '14:00', 20, 5, [{ time: '14:23', minutes: 10 }]);
  assert.deepEqual(r.pauses.map((p) => [p.start, p.end]), [['14:23', '14:33']]);
  assert.equal(r.turns[1].start, '14:33');
});

test('deux pauses, la seconde calculée sur les horaires déjà décalés', () => {
  const r = rotation(7, '14:00', 20, 5, [{ label: 'Maghrib', time: '16:20', minutes: 10 }, { label: 'Asr', time: '14:40', minutes: 15 }]);
  assert.deepEqual(r.pauses.map((p) => [p.label, p.start, p.end]), [['Asr', '14:45', '15:00'], ['Maghrib', '16:35', '16:45']]);
  assert.equal(r.end, '17:05');
});

test('hors du créneau ou pendant le dernier atelier : sans effet', () => {
  const plain = rotation(7, '14:00', 20, 5);
  for (const time of ['12:50', '14:00', '16:40', '18:00']) assert.deepEqual(starts(rotation(7, '14:00', 20, 5, [{ time, minutes: 15 }])), starts(plain), time);
});

test('pauses nettoyées : durée bornée, heure illisible écartée', () => {
  assert.deepEqual(cleanBreaks([{ time: '14h40', minutes: 500 }, { time: 'asr' }]), [{ label: 'Pause prière', time: '14:40', minutes: 60 }]);
  assert.deepEqual(cleanBreaks(null), []);
});
