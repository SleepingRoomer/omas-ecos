import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requestCounts, swapDemand, swapMatches } from '../public/js/jp-shared.js';

const swap = (id, slot_id, wanted, state = 'open') => ({ kind: 'swap', id, slot_id, wanted, state });
const slots = [{ id: 1 }, { id: 2 }, { id: 3 }];

test('compteurs : une demande sans réponse ou d\'un inscrit parti n\'est plus en attente', () => {
  const C = requestCounts([swap(1, 1, [2]), swap(2, 1, [2], 'done'), swap(3, 1, [2], 'expired'), swap(4, 1, [], 'gone'), { kind: 'duo', state: 'broken' }, { kind: 'duo', state: 'done' }]);
  assert.deepEqual(C, { swap: { total: 4, open: 1, done: 1, ended: 2 }, duo: { total: 2, open: 0, done: 1, ended: 1 } });
});

test('créneaux demandés : seulement les demandes ouvertes, sans les codes privés', () => {
  const d = swapDemand(slots, [swap(1, 1, [2, 3]), swap(2, 1, []), swap(3, 2, [1], 'done'), swap(4, 3, [2])]);
  assert.deepEqual(d, [{ slot_id: 1, leaving: 1, wanting: 0 }, { slot_id: 2, leaving: 0, wanting: 2 }, { slot_id: 3, leaving: 1, wanting: 1 }]);
});

test('demandes qui se correspondent : chacune une seule fois, jamais sur un simple sens unique', () => {
  const pairs = swapMatches([swap(1, 1, [2]), swap(2, 2, [1, 3]), swap(3, 3, [1]), swap(4, 2, [1], 'cancelled')]);
  assert.deepEqual(pairs.map(([a, b]) => [a.id, b.id]), [[1, 2]]);
});
