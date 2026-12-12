// Vidéos des stations (src/media.js) : le ménage de la nuit ne retire que ce que plus personne ne cite
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sweepMedia, mediaStatus } from '../src/media.js';

const day = 864e5;
function fakeEnv(objects, usedKeys) {
  const deleted = [];
  return {
    deleted,
    DB: { prepare: (sql) => ({ all: async () => ({ results: usedKeys.map((k) => ({ r2_key: k })) }), first: async () => ({ n: usedKeys.length, bytes: 0 }), sql }) },
    MEDIA: {
      list: async () => ({ objects: objects.map(([key, ageDays]) => ({ key, uploaded: new Date(Date.now() - ageDays * day) })), truncated: false }),
      delete: async (keys) => { deleted.push(...[].concat(keys)); },
    },
  };
}

test('ménage des vidéos : seules les vidéos orphelines et anciennes partent', async () => {
  const env = fakeEnv([['stations/1/a', 3], ['stations/1/b', 3], ['stations/2/c', 0.2]], ['stations/1/a']);
  const r = await sweepMedia(env);
  assert.deepEqual(env.deleted, ['stations/1/b']); // « a » est encore cité, « c » est un envoi de moins d'un jour
  assert.equal(r.deleted, 1);
});

test('sans bucket R2, rien ne se passe et l\'état le dit', async () => {
  assert.deepEqual(await sweepMedia({ DB: {} }), { off: true });
  assert.deepEqual(await mediaStatus({ DB: {} }), { configured: false });
});
