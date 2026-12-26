import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rotation, rotationNow } from '../public/js/jp-shared.js';

test('tour en cours : avant, pendant, entre deux tours, pause et fin', () => {
  // 9 h, trois ateliers de 20 min, 5 min de transition, pause de 15 min après le deuxième tour
  const s = rotation(3, '09:00', 20, 5, [{ label: 'Pause', time: '09:40', minutes: 15 }]);
  const at = (t) => { const n = rotationNow(s, t); return [n.phase, n.turn?.turn]; };
  assert.deepEqual(at('08:30'), ['avant', 1]);
  assert.deepEqual(at('09:00'), ['tour', 1]);
  assert.deepEqual(at('09:20'), ['change', 2]);
  assert.deepEqual(at('09:25'), ['tour', 2]);
  assert.deepEqual(at('09:45'), ['pause', 3]);
  assert.deepEqual(at('10:00'), ['tour', 3]);
  assert.deepEqual(at('10:20'), ['fini', undefined]);
});
