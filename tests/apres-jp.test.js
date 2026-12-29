import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apresState, isBlocked, fichesFrom, cleanJustification, cleanRetour, mean, tally, stationAnswers, MOTIFS } from '../public/js/apres-jp-shared.js';

test('état d\'un inscrit : jamais bloqué sans décision, et une présence corrigée débloque', () => {
  const at = '2026-12-27T08:40:00Z';
  assert.equal(apresState({}, false), 'avant');
  assert.equal(apresState({}, true), 'a_verifier');
  assert.equal(apresState({ absence: 'bloque' }, true), 'bloque');
  assert.equal(apresState({ absence: 'excuse' }, true), 'excuse');
  assert.equal(apresState({ checked_in_at: at }, false), 'avant');
  assert.equal(apresState({ checked_in_at: at, absence: 'bloque' }, true), 'retour');
  assert.equal(apresState({ checked_in_at: at, retour: 1 }, true), 'rendu');
  assert.equal(isBlocked({ absence: 'bloque' }), true);
  assert.equal(isBlocked({ absence: 'bloque', checked_in_at: at }), false);
  assert.equal(isBlocked(null), false);
});

test('fiches : ouvertes par le retour, et à un excusé avec les points clés', () => {
  assert.equal(fichesFrom('rendu', 0), true);
  assert.equal(fichesFrom('retour', 1), false);
  assert.equal(fichesFrom('excuse', 1), true);
  assert.equal(fichesFrom('excuse', 0), false);
  assert.equal(fichesFrom('a_verifier', 1), false);
});

test('justification : motif, « avais-tu prévenu » et explication obligatoires', () => {
  assert.equal(cleanJustification({}).errors.length, 3);
  assert.deepEqual(cleanJustification({ motif: MOTIFS[0], prevenu: 'non', texte: 'Une explication assez longue pour être lue.' }).errors, []);
});

const st = { intervenants: 4, materiel: 2, pratique: 3, duree: 'court', critique: ' Trop vite ' };
const general = { global: 4, accueil: 5, organisation: 3, duree: 'bien', groupe: 'grand', priorite: 'Plus de temps' };

test('retour complet : nettoyé, sans champ inconnu', () => {
  const r = cleanRetour({ nom: 'X', general, stations: { 7: st, 8: { pas_fait: true, duree: 'bien' }, 99: st }, projet: { interet: 'oui', ecrire: 'modele', groupe: 'cherche', rythme: 'bien', moments: ['samedi', 'lune'], contact: true } }, [{ id: 7, title: 'Suture' }, { id: 8, title: 'ACR' }]);
  assert.deepEqual(r.missing, []);
  assert.deepEqual(Object.keys(r.answers), ['general', 'stations', 'projet']);
  assert.deepEqual(Object.keys(r.answers.stations), ['7', '8']);
  assert.deepEqual(r.answers.stations[8], { pas_fait: true });
  assert.equal(r.answers.stations[7].critique, 'Trop vite');
  assert.deepEqual(r.answers.projet.moments, ['samedi']);
  assert.equal('contact' in r.answers.projet, false);
  assert.equal(r.contact, true);
});

test('retour incomplet : une station ne peut pas être sautée en silence, une note hors échelle est refusée', () => {
  const r = cleanRetour({ general, stations: { 7: { ...st, materiel: 9 } }, projet: { interet: 'non', contact: true } }, [{ id: 7, title: 'Suture' }, { id: 8, title: 'ACR' }]);
  assert.ok(r.missing.includes('Suture : le matériel'));
  assert.equal(r.missing.filter((m) => m.startsWith('ACR')).length, 4);
  assert.equal(r.contact, false);
});

test('synthèse', () => {
  assert.equal(mean([4, null, 2]), 3);
  assert.equal(mean([]), null);
  assert.deepEqual(tally(['a', 'b', 'a'], [['a', 'A'], ['b', 'B']]).map((t) => t.n), [2, 1]);
  assert.equal(stationAnswers([{ slot_id: 1, answers: { stations: { 7: st } } }, { slot_id: 1, answers: { stations: { 7: { pas_fait: true } } } }], 7).length, 1);
});
