// Numéros des ateliers d'une journée procédure : toujours à la suite, et les intervenants suivent
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveAtelier, renumberAteliers, renameAnimators, atelierTeam } from '../public/js/jp-shared.js';

const at = (code, position, active = 1) => ({ code, position, active });

test('atelier 6 supprimé : le 7 devient le 6, les autres ne bougent pas', () => {
  assert.deepEqual(renumberAteliers([1, 2, 3, 4, 5, 7].map((n) => at(`P${n}`, n - 1))), { P7: 'P6' });
  assert.deepEqual(renumberAteliers([1, 2, 3].map((n) => at(`P${n}`, n - 1))), {});
});

test('un atelier inactif passe après les actifs, et retrouve sa place une fois réactivé', () => {
  assert.deepEqual(renumberAteliers([at('P1', 0), at('P2', 1, 0), at('P3', 2)]), { P3: 'P2', P2: 'P3' });
  assert.deepEqual(renumberAteliers([at('P1', 0), at('P3', 1), at('P2', 2)]), { P3: 'P2', P2: 'P3' });
});

test('les intervenants placés suivent leur atelier, même quand deux numéros s\'échangent', () => {
  const an = { P2: 'Ana B', P3: 'Zoé C, Max D', _ids: { P2: [4], P3: [7] } };
  const out = renameAnimators(an, { P2: 'P3', P3: 'P2' });
  assert.deepEqual(atelierTeam(out, 'P3'), atelierTeam(an, 'P2'));
  assert.deepEqual(atelierTeam(out, 'P2'), atelierTeam(an, 'P3'));
  assert.deepEqual(renameAnimators({}, { P7: 'P6' }), {});
});

test('changer le numéro d\'un atelier : il prend la place, les autres se décalent, les inactifs restent à la fin', () => {
  const L = [1, 2, 3, 4].map((id) => ({ id, active: 1 })).concat({ id: 9, active: 0 });
  assert.deepEqual(moveAtelier(L, 4, 2), [1, 4, 2, 3, 9]);
  assert.deepEqual(moveAtelier(L, 1, 4), [2, 3, 4, 1, 9]);
  assert.deepEqual(moveAtelier(L, 2, 2), [1, 2, 3, 4, 9]);
});
