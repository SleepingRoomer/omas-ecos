// Affiches des ateliers d'une journée procédure en PDF : une page A4 paysage par atelier, à enregistrer ou à envoyer.
// Chaque affiche est dessinée en image, car les polices standard du PDF n'ont ni les emojis ni la police d'INES.
// Même mise en page que l'impression (`.poster` dans style.css) : changer l'une, c'est changer l'autre.
import { atelierNo } from './jp-shared.js';
import { pdfText } from './convocation-pdf.js';

const W = 2480; const H = 1754; // A4 paysage, un peu plus de 200 points par pouce
const MM = W / 297; const PT = MM * 25.4 / 72;
const PURPLE = '#6b4f9e';
const font = (weight, size) => `${weight} ${size}px "Rethink Sans", system-ui, sans-serif`;
const plain = (size) => `400 ${size}px Arial, Helvetica, sans-serif`; // l'étage, la journée et l'emoji, comme dans \`.sheet\`

// Coupe un texte en lignes ; `measure` rend la largeur d'un texte
export function posterLines(text, max, measure) {
  const lines = []; let line = '';
  for (const word of String(text || '').split(/\s+/).filter(Boolean)) {
    if (line && measure(`${line} ${word}`) > max) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

function drawPoster(g, a, event) {
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const text = (s, f, color, lineH, spacing = 0) => ({ h: lineH, draw: (y) => {
    // hauteur de ligne calculée sur la police du texte, comme dans la page, même pour un emoji
    g.font = f; g.fillStyle = color; if ('letterSpacing' in g) g.letterSpacing = `${spacing}px`;
    const m = g.measureText('x'); const up = m.fontBoundingBoxAscent; const down = m.fontBoundingBoxDescent;
    g.fillText(s, W / 2, y + (lineH - up - down) / 2 + up);
  } });
  const no = `Atelier ${atelierNo(a.code)}`;
  const title = 48 * PT; const sub = 18 * PT; const pill = 26 * PT;
  g.font = font(800, title); if ('letterSpacing' in g) g.letterSpacing = `${-0.02 * title}px`;
  const lines = posterLines(a.title, 240 * MM, (s) => g.measureText(s).width);
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  const label = text(no, font(800, pill), '#fff', pill);
  const blocks = [
    a.emoji && [text(a.emoji, plain(70 * MM), '#000', 70 * MM)],
    [{ h: pill + 6 * MM, draw: (y) => {
      g.font = font(800, pill); const w = g.measureText(no).width + 18 * MM; const h = pill + 6 * MM;
      g.fillStyle = PURPLE; g.beginPath(); g.roundRect((W - w) / 2, y, w, h, h / 2); g.fill();
      label.draw(y + 3 * MM);
    } }],
    lines.length && lines.map((l) => text(l, font(800, title), '#191a3f', 1.05 * title, -0.02 * title)),
    a.etage && [text(a.etage, plain(sub), '#555', 1.4 * sub)],
    [text(event, plain(sub), '#555', 1.4 * sub)],
  ].filter(Boolean);
  const gap = 6 * MM;
  let y = (H - blocks.flat().reduce((t, b) => t + b.h, 0) - gap * (blocks.length - 1)) / 2;
  for (const b of blocks) { for (const l of b) { l.draw(y); y += l.h; } y += gap; }
}

// Un PDF d'une image JPEG par page A4 paysage. images : [{ data: Uint8Array, w, h }]
export function imagesPdf(images) {
  const enc = new TextEncoder(); const parts = []; const at = []; let size = 0;
  const add = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length; };
  const obj = (...body) => { at.push(size); add(`${at.length} 0 obj\n`); body.forEach(add); add('\nendobj\n'); };
  add('%PDF-1.4\n');
  obj('<< /Type /Catalog /Pages 2 0 R /Lang (fr-FR) >>');
  obj(`<< /Type /Pages /Kids [${images.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] /Count ${images.length} >>`);
  images.forEach(({ data, w, h }, i) => {
    const id = 3 + i * 3; const draw = 'q 841.89 0 0 595.28 0 0 cm /I Do Q';
    obj(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 841.89 595.28] /Resources << /XObject << /I ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`);
    obj(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${data.length} >>\nstream\n`, data, '\nendstream');
    obj(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  });
  const xref = size;
  add(`xref\n0 ${at.length + 1}\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${at.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(size); let pos = 0;
  for (const b of parts) { out.set(b, pos); pos += b.length; }
  return out;
}

export const postersName = (event) => `affiches-${pdfText(event).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').toLowerCase().replace(/^-+|-+$/g, '') || 'ateliers'}.pdf`;

export async function savePosters(ateliers, event) {
  await document.fonts.load('800 40px "Rethink Sans"');
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d'); const images = [];
  for (const a of ateliers) {
    drawPoster(g, a, event);
    const blob = await new Promise((ok) => { canvas.toBlob(ok, 'image/jpeg', 0.92); });
    if (!blob) throw new Error('Les affiches n\'ont pas pu être créées : réessaie, ou passe par l\'impression.');
    images.push({ data: new Uint8Array(await blob.arrayBuffer()), w: W, h: H });
  }
  const url = URL.createObjectURL(new Blob([imagesPdf(images)], { type: 'application/pdf' }));
  const link = document.createElement('a'); link.href = url; link.download = postersName(event);
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
