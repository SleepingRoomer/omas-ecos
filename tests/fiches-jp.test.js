// Fiches procédures : ouvertes à un inscrit de journée procédure par son retour ; les autres membres les gardent
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fichesOpen } from '../src/progression.js';

// base sans la migration 0024 : la requête sur jp_suivi échoue
const old = (row) => ({ prepare: (sql) => ({ bind: () => ({ first: async () => { if (/jp_suivi/.test(sql)) throw new Error('no such table'); return row; } }) }) });

test('sans la migration 0024 : les fiches suivent les points clés, comme avant', async () => {
  const s = { kind: 'participant', subject_id: 1 };
  assert.equal(await fichesOpen(old({ k: 0 }), s), false);
  assert.equal(await fichesOpen(old({ k: 1 }), s), true);
  assert.equal(await fichesOpen(old(null), s), false);
});

test('les autres membres gardent les fiches', async () => {
  for (const kind of ['etudiant', 'admin', 'benevole', 'auteur']) assert.equal(await fichesOpen(old(null), { kind, subject_id: 1 }), true);
});
