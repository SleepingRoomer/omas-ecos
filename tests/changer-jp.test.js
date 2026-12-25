import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slotFull, freeGroup, groupError } from '../public/js/jp-shared.js';

test('créneau complet : à la dernière place prise, jamais sans nombre de places', () => {
  assert.deepEqual([slotFull(24, 25), slotFull(25, 25), slotFull(26, 25), slotFull(99, null)], [false, true, true, false]);
});

test('groupe d\'arrivée : le moins rempli, un groupe vide compris, aucun si les groupes ne sont pas formés', () => {
  assert.equal(freeGroup([], 6), null);
  assert.equal(freeGroup([1, 1, 2, 3, 3], 3), 2);
  assert.equal(freeGroup([1, 2], 3), 3);
  assert.equal(freeGroup([1, 2, 3], 3), 1);
});

test('changement de groupe : seulement vers un groupe du créneau, une fois les groupes formés', () => {
  const p = { status: 'inscrit', slot_id: 4, group_no: 6 };
  assert.equal(groupError(p, 2, 6), null);
  for (const g of [0, 7, 2.5, '2', null]) assert.match(groupError(p, g, 6), /n'existe pas/);
  assert.match(groupError({ ...p, group_no: null }, 2, 6), /pas encore formés/);
  assert.match(groupError({ ...p, slot_id: null }, 2, 6), /pas de créneau/);
  assert.match(groupError({ ...p, status: 'annule' }, 2, 6), /annulée/);
});
