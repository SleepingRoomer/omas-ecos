// Fiches procédures : cachées aux inscrits d'une journée procédure tant que les points clés ne sont pas publiés
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fichesOpen } from '../src/progression.js';

const db = (row) => ({ prepare: () => ({ bind: () => ({ first: async () => row }) }) });

test('inscrit : fiches fermées avant la publication des points clés, ouvertes après', async () => {
  const s = { kind: 'participant', subject_id: 1 };
  assert.equal(await fichesOpen(db({ k: 0 }), s), false);
  assert.equal(await fichesOpen(db({ k: 1 }), s), true);
  assert.equal(await fichesOpen(db(null), s), false);
});

test('les autres membres gardent les fiches', async () => {
  for (const kind of ['etudiant', 'admin', 'benevole', 'auteur']) assert.equal(await fichesOpen(db(null), { kind, subject_id: 1 }), true);
});
