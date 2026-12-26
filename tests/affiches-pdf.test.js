import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imagesPdf, posterLines, postersName } from '../public/js/affiches-pdf.js';

test('affiches en PDF : une page A4 paysage par affiche, positions et octets des images exacts', () => {
  const img = (k) => ({ data: Uint8Array.from([0xff, 0xd8, k, 0x00, 0x80, 0xff, 0xd9]), w: 20, h: 14 });
  const s = Buffer.from(imagesPdf([img(1), img(2), img(3)])).toString('latin1');
  assert.match(s, /\/Count 3 /);
  assert.equal(s.match(/\/MediaBox \[0 0 841\.89 595\.28\]/g).length, 3);
  assert.ok(s.includes('stream\n\xff\xd8\x02\x00\x80\xff\xd9\nendstream'));
  const xref = Number(s.match(/startxref\n(\d+)/)[1]);
  assert.equal(s.slice(xref, xref + 4), 'xref');
  [...s.slice(xref).matchAll(/^(\d{10}) 00000 n /gm)].forEach((m, i) => assert.ok(s.slice(Number(m[1])).startsWith(`${i + 1} 0 obj`)));
});

test('affiches en PDF : titre coupé entre les mots, nom de fichier simple', () => {
  assert.deepEqual(posterLines('Gants stériles et injection IM', 16, (t) => t.length), ['Gants stériles', 'et injection IM']);
  assert.deepEqual(posterLines('', 16, (t) => t.length), []);
  assert.equal(postersName('Journées procédure 2026-2027'), 'affiches-journees-procedure-2026-2027.pdf');
  assert.equal(postersName('🩺'), 'affiches-ateliers.pdf');
});
