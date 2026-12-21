// Vœux de créneau des journées procédure : règles, ouverture, visibilité et attribution
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanWishRules, checkJpWishes, jpWishesOpen, jpSlotVisible, jpCapacity, autoInvitees, cleanSwapRules, jpSwapWindow, cleanDuoRules, jpDuoWindow, formGroups } from '../public/js/jp-shared.js';
import { solve } from '../public/js/matching.js';

const SLOTS = [{ id: 11 }, { id: 12 }, { id: 13 }, { id: 14 }];
const R = cleanWishRules({ open: true, until: '2027-01-05T19:00:00Z' });

test('règles : deux créneaux possibles au moins, deux idéaux au plus, le reste possible par défaut', () => {
  assert.match(checkJpWishes(SLOTS, R, { 11: 0, 12: 0, 13: 0 }).errors.join(), /au moins 2/);
  assert.match(checkJpWishes(SLOTS, R, { 11: 2, 12: 2, 13: 2 }).errors.join(), /au plus 2/);
  assert.deepEqual(checkJpWishes(SLOTS, R, { 11: 2, 12: 0, 13: 0 }).errors, []);
  assert.deepEqual(checkJpWishes(SLOTS, R, null).wishes, { 11: 1, 12: 1, 13: 1, 14: 1 });
  assert.deepEqual(checkJpWishes(SLOTS, R, { 11: 9, 99: 2 }).wishes, { 11: 1, 12: 1, 13: 1, 14: 1 });
});

test('ouverture : fermée à la date limite et dès la publication', () => {
  const before = Date.parse('2027-01-05T18:59:00Z');
  assert.equal(jpWishesOpen(R, before), true);
  assert.equal(jpWishesOpen(R, before + 6e4), false);
  assert.equal(jpWishesOpen({ ...R, published: true }, before), false);
  assert.equal(jpWishesOpen(null, before), false);
});

test('créneau caché tant que rien n\'est publié, sauf pour une journée sans vœux', () => {
  assert.equal(jpSlotVisible(null), true);
  assert.equal(jpSlotVisible(R), false);
  assert.equal(jpSlotVisible({ ...R, published: true }), true);
});

test('attribution de 98 inscrits sur quatre créneaux : tous placés, effectifs tenus, aucun impossible évitable', () => {
  const cap = jpCapacity(R, 98, 4);
  assert.equal(cap, 25);
  const people = Array.from({ length: 98 }, (_, i) => ({ id: i + 1, given: i < 80,
    w: checkJpWishes(SLOTS, R, i < 80 ? { 11: 2, 12: 1, 13: i % 3 ? 1 : 0, 14: i % 2 ? 1 : 0 } : null).wishes }));
  const a = solve(SLOTS.map((s) => String(s.id)), people, cap, 7);
  assert.equal(a.stats.placed, 98);
  assert.equal(a.stats.impossible, 0);
  assert.equal(a.stats.ideal, 25);
  assert.equal(a.stats.withWishes, 80);
  const per = {}; for (const k of a.result.values()) per[k] = (per[k] || 0) + 1;
  assert.ok(Object.values(per).every((n) => n <= cap));
});

test('envoi automatique : rien sans choix explicite', () => {
  assert.equal(cleanWishRules({ open: true }).auto_invite, null);
  assert.equal(cleanWishRules({ auto_invite: true }).auto_invite, true);
  assert.equal(cleanWishRules({ auto_invite: false }).auto_invite, false);
});

test('envoi automatique : une fois par inscrit, sans doublon ni adresse vide', () => {
  const p = (id, first_name, email, code = `C${id}`) => ({ id, first_name, last_name: 'Test', email, code });
  const people = [p(1, 'Ana', 'a@x.fr'), p(2, 'Bob', 'a@x.fr'), p(3, 'Cléo', ''), p(4, 'ana', 'A@x.fr '), p(5, 'Dan', 'd@x.fr')];
  const ids = (...a) => autoInvitees(...a).map((x) => x.id);
  assert.deepEqual(ids(people, new Set()), [1, 2, 5]); // même adresse mais deux personnes : chacune son code
  assert.deepEqual(ids(people, new Set([1, 2])), [5]); // le doublon 4 ne reçoit rien, même si 1 a déjà son code
  assert.deepEqual(ids(people, new Set(), new Set(['C4', 'C5'])), [5]);
});

test('échanges : fermés par défaut, puis jusqu\'à 48 h avant la première des deux convocations', () => {
  const sat = { day: '2027-01-16', convocation: '13:30' }; const sun = { day: '2027-01-17', convocation: '08:30' };
  assert.deepEqual(cleanSwapRules(null), { open: false, close_hours: 48 });
  assert.equal(cleanSwapRules({ close_hours: '0' }).close_hours, 0);
  assert.equal(jpSwapWindow(cleanSwapRules(null), [sat], 0).ok, false);
  const R2 = cleanSwapRules({ open: true });
  assert.equal(jpSwapWindow(R2, [sun, sat], 0).until, '2027-01-14T12:30:00.000Z'); // heure de Paris, le samedi compte
  assert.equal(jpSwapWindow(R2, [sun, sat], Date.parse('2027-01-14T12:29:00Z')).ok, true);
  assert.equal(jpSwapWindow(R2, [sun, sat], Date.parse('2027-01-14T12:30:00Z')).ok, false);
  assert.equal(jpSwapWindow(R2, [sun], Date.parse('2027-01-14T12:30:00Z')).ok, true);
  assert.equal(jpSwapWindow(R2, [undefined], 0).ok, false);
});

test('groupes : à tour de rôle sans binôme, binômes ensemble et effectifs équilibrés', () => {
  const ids = Array.from({ length: 25 }, (_, i) => i + 1);
  const sizes = (m) => [1, 2, 3, 4, 5, 6].map((g) => [...m.values()].filter((x) => x === g).length);
  assert.deepEqual([...formGroups(ids, [], 6)], ids.map((id, i) => [id, (i % 6) + 1]));
  for (const k of [1, 6, 7, 9]) {
    const duos = Array.from({ length: k }, (_, i) => [i + 1, 25 - i]);
    const m = formGroups(ids, duos, 6);
    assert.equal(m.size, 25);
    for (const [a, b] of duos) assert.equal(m.get(a), m.get(b));
    assert.deepEqual(sizes(m).sort(), [4, 4, 4, 4, 4, 5]);
  }
  // binôme d'un autre créneau, ou personne déjà en binôme : ignoré
  assert.deepEqual([...formGroups([1, 2, 3], [[1, 99], [2, 3], [3, 1]], 3)], [[2, 1], [3, 1], [1, 2]]);
});

test('binômes : seulement après publication, avant la date limite et la formation des groupes', () => {
  const D = cleanDuoRules({ open: true, until: '2027-01-10T19:00:00Z' }); const p = { slot_id: 1, group_no: null };
  const t = Date.parse('2027-01-10T18:59:00Z');
  assert.equal(jpDuoWindow(cleanDuoRules(null), true, p, t).ok, false);
  assert.equal(jpDuoWindow(D, true, p, t).ok, true);
  assert.equal(jpDuoWindow(D, false, p, t).ok, false);
  assert.equal(jpDuoWindow(D, true, { slot_id: 1, group_no: 2 }, t).ok, false);
  assert.equal(jpDuoWindow(D, true, { slot_id: null }, t).ok, false);
  assert.equal(jpDuoWindow(D, true, p, t + 60e3).ok, false);
});
