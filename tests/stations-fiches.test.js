// Stations d'entraînement de l'onglet des fiches
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { STATIONS, DOCUMENTS, MANNEQUINS, isDocumentPath } from '../src/stations-fiches-data.js';
import { FICHES } from '../src/fiches-data.js';

test('chaque station est complète et renvoie à une fiche existante', () => {
  const ids = new Set(FICHES.map((f) => f.id));
  assert.equal(new Set(STATIONS.map((s) => s.id)).size, STATIONS.length);
  for (const s of STATIONS) {
    assert.ok(ids.has(s.fiche), s.id);
    assert.match(s.id, /^[\w-]+$/);
    assert.ok(s.contexte && s.devez.length && s.pas.length && s.grille.length >= 14, s.id);
    assert.equal(new Set(s.grille).size, s.grille.length, s.id);
  }
});

test('ni consigne de mannequin ni source douteuse dans les stations', () => {
  assert.doesNotMatch(JSON.stringify(STATIONS), /mise en place|leaks?\b|\u2014/i);
});

test('les documents existent, et leur dossier ne s\'ouvre jamais en direct', () => {
  for (const d of [...DOCUMENTS, ...STATIONS.flatMap((s) => s.images || [])]) assert.ok(existsSync(new URL(`../public/documents/${d.file}`, import.meta.url)), d.file);
  for (const p of ['/documents/a.pdf', '//documents/a.pdf', '/%64ocuments/a.pdf', '/documents%2Fa.pdf', '/%zz']) assert.equal(isDocumentPath(p), true, p);
  for (const p of ['/', '/jp26', '/fiches/img/sha.jpg']) assert.equal(isDocumentPath(p), false, p);
});

test('chaque mannequin renvoie en https à son fabricant et à une fiche existante', () => {
  const ids = new Set(FICHES.map((f) => f.id));
  for (const m of MANNEQUINS) {
    assert.ok(ids.has(m.fiche), m.fiche);
    assert.ok(['www.adam-rouilly.co.uk', 'www.m3d-print.com', 'limbsandthings.com'].includes(new URL(m.url).hostname) && m.url.startsWith('https://'), m.url);
  }
});
