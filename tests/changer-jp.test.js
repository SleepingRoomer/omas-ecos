import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slotFull, freeGroup } from '../public/js/jp-shared.js';

test('créneau complet : à la dernière place prise, jamais sans nombre de places', () => {
  assert.deepEqual([slotFull(24, 25), slotFull(25, 25), slotFull(26, 25), slotFull(99, null)], [false, true, true, false]);
});

test('groupe d\'arrivée : le moins rempli, un groupe vide compris, aucun si les groupes ne sont pas formés', () => {
  assert.equal(freeGroup([], 6), null);
  assert.equal(freeGroup([1, 1, 2, 3, 3], 3), 2);
  assert.equal(freeGroup([1, 2], 3), 3);
  assert.equal(freeGroup([1, 2, 3], 3), 1);
});
