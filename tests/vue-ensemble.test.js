import test from 'node:test';
import assert from 'node:assert/strict';
import { jpSteps, whenLabel } from '../public/js/jp-shared.js';

const ateliers = [{ code: 'P1', status: 'validee' }, { code: 'P2', status: 'relecture' }];
const slot = (animators = {}) => ({ id: 1, animators });
const state = (r, k) => r.steps.find((s) => s.key === k).state;

test('journée vide : on commence par les fiches, le reste attend', () => {
  const r = jpSteps({ jp: {}, plan: { ateliers: [], slots: [] }, participants: [] });
  assert.equal(r.next, 'ateliers');
  assert.equal(state(r, 'intervenants'), 'wait');
  assert.equal(state(r, 'groupes'), 'wait');
  assert.equal(state(r, 'jour'), 'wait');
});

test('fiches : terminé seulement quand toutes sont validées', () => {
  const r = jpSteps({ jp: {}, plan: { ateliers, slots: [slot()] }, participants: [] });
  assert.equal(state(r, 'ateliers'), 'todo');
  assert.match(r.steps[0].detail, /1 sur 2 validée, 1 en relecture/);
  const ok = jpSteps({ jp: {}, plan: { ateliers: ateliers.map((a) => ({ ...a, status: 'validee' })), slots: [slot()] }, participants: [] });
  assert.equal(state(ok, 'ateliers'), 'done');
});

test('intervenants : un nom saisi à la main ou un intervenant placé compte, pas la clé _ids', () => {
  const r = jpSteps({ jp: {}, plan: { ateliers, slots: [slot({ P1: 'Dr Martin', P2: '', _ids: {} }), slot({ P1: '', P2: '', _ids: { P2: 4 } })] }, intervenants: 3 });
  assert.equal(r.counts.seats, 4);
  assert.equal(r.counts.filled, 2);
  assert.equal(state(r, 'intervenants'), 'todo');
});

test('inscrits et groupes : les annulés ne comptent pas', () => {
  const parts = [
    { status: 'inscrit', slot_id: 1, group_no: 1 }, { status: 'inscrit', slot_id: 1, group_no: null },
    { status: 'inscrit', slot_id: null, group_no: null }, { status: 'annule', slot_id: null, group_no: null },
  ];
  const r = jpSteps({ jp: {}, plan: { ateliers, slots: [slot()] }, participants: parts });
  assert.equal(r.counts.inscrits, 3);
  assert.equal(r.counts.noSlot, 1);
  assert.equal(r.counts.noGroup, 1);
  assert.equal(state(r, 'inscrits'), 'todo');
  assert.equal(state(r, 'groupes'), 'todo');
});

test('jour J : à faire quand les groupes sont prêts, terminé quand tout est publié', () => {
  const parts = [{ status: 'inscrit', slot_id: 1, group_no: 1 }];
  const plan = { ateliers, slots: [slot()] };
  assert.equal(state(jpSteps({ jp: {}, plan, participants: parts }), 'jour'), 'todo');
  assert.equal(state(jpSteps({ jp: { show_planning: 1, keypoints_published: 1 }, plan, participants: parts }), 'jour'), 'done');
});

test('whenLabel : à venir, demain, en cours, terminée', () => {
  const days = ['2026-12-19', '2026-12-20'];
  assert.equal(whenLabel(days, '2026-12-16').label, 'Dans 3 jours');
  assert.equal(whenLabel(days, '2026-12-18').label, 'Demain');
  assert.equal(whenLabel(days, '2026-12-19').key, 'now');
  assert.equal(whenLabel(days, '2026-12-21').key, 'past');
  assert.equal(whenLabel([], '2026-12-21').key, 'none');
});

// ---------- tableau de bord d'une session : l'équipe résumée ----------
import { staffTodos } from '../src/dashboard.js';

const half = (label, o = {}) => ({ label, need: 23, got: 23, missing: [], need_reserve: true, reserve: 1, accueil: 1, chrono: 1, ...o });

test('équipe complète : rien à faire', () => {
  assert.deepEqual(staffTodos([half('sam. 6 matin'), half('sam. 6 après-midi')], 30), []);
});

test('équipe : une ligne par manque, pas une par demi-journée', () => {
  const empty = { got: 0, missing: ['A1', 'A2'], reserve: 0, accueil: 0, chrono: 0 };
  const r = staffTodos([half('sam. 6 matin', empty), half('sam. 6 après-midi', empty), half('dim. 7 matin', empty), half('dim. 7 après-midi', empty)], 52);
  assert.equal(r.length, 4);
  assert.match(r[0].text, /^92 postes à pourvoir dans les salles, sur toutes les demi-journées\.$/);
  assert.ok(r.every((t) => t.level === 'todo'));
});

test('équipe : une seule demi-journée incomplète garde son détail, et devient urgente à une semaine', () => {
  const r = staffTodos([half('sam. 6 matin', { got: 21, missing: ['A1', 'B2'] }), half('sam. 6 après-midi', { chrono: 0 })], 5);
  assert.equal(r.length, 2);
  assert.equal(r[0].level, 'urgent');
  assert.match(r[0].text, /sam\. 6 matin : 2 postes à pourvoir \(A1, B2\)/);
  assert.match(r[1].text, /Personne au chrono : sam\. 6 après-midi\./);
  assert.equal(r[1].level, 'todo');
});
