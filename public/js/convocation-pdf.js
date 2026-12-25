// Convocation en PDF, à télécharger depuis l'espace de l'étudiant (ECOS) ou de l'inscrit (journées procédure).
// Petit générateur maison, sans bibliothèque : une page A4, polices standard du PDF, texte sélectionnable.

const W = 595; const H = 842; const M = 48;
const INK = [0.13, 0.12, 0.2]; const GREY = [0.4, 0.39, 0.46]; const BLUE = [0.176, 0.184, 0.518]; const LINE = [0.85, 0.85, 0.9]; const WHITE = [1, 1, 1];

// Largeurs des polices Helvetica (caractères 32 à 126), pour couper les lignes au bon endroit
const WIDTHS = {
  regular: [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584],
  bold: [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584],
};

// Caractères hors latin-1 que les polices standard savent écrire, et lettres sans équivalent direct
const CP1252 = { '€': 0x80, '…': 0x85, 'Š': 0x8a, 'Œ': 0x8c, 'Ž': 0x8e, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, 'š': 0x9a, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f };
const LETTERS = { 'ł': 'l', 'Ł': 'L', 'đ': 'd', 'Đ': 'D', 'ı': 'i', 'ħ': 'h', 'ə': 'e', 'ʼ': '\'' };

export function pdfText(s) {
  let out = '';
  for (const ch of String(s ?? '').normalize('NFC').replace(/[\u00a0\u2000-\u200a\u202f\t]/g, ' ')) {
    const c = ch.codePointAt(0);
    if ((c >= 32 && c < 127) || (c > 160 && c < 256)) out += ch;
    else if (CP1252[ch]) out += String.fromCharCode(CP1252[ch]);
    else if (LETTERS[ch]) out += LETTERS[ch];
    else out += [...ch.normalize('NFD')].filter((x) => x >= ' ' && x <= '~').join(''); // lettre sans son accent ; emoji retiré
  }
  return out;
}

function width(raw, size, bold) {
  const t = WIDTHS[bold ? 'bold' : 'regular'];
  let w = 0;
  for (const ch of raw) {
    const c = ch.charCodeAt(0);
    const base = c < 127 ? c : ch.normalize('NFD').charCodeAt(0);
    w += t[base - 32] ?? (c === 0x92 || c === 0x91 ? 222 : c === 0x9c ? 944 : c === 0x8c || c === 0x85 || c === 0x97 ? 1000 : 556);
  }
  return (w * size) / 1000;
}

export function wrap(text, size, max, bold = false) {
  const lines = [];
  for (const para of String(text ?? '').replace(/\r/g, '').split('\n')) {
    let line = '';
    for (let word of pdfText(para).split(/ +/).filter(Boolean)) {
      if (line && width(`${line} ${word}`, size, bold) > max) { lines.push(line); line = ''; }
      while (width(word, size, bold) > max) { // un mot plus long que la ligne, une adresse par exemple
        let n = word.length - 1;
        while (n > 1 && width(word.slice(0, n), size, bold) > max) n--;
        lines.push(word.slice(0, n)); word = word.slice(n);
      }
      line = line ? `${line} ${word}` : word;
    }
    lines.push(line);
  }
  while (lines.length > 1 && !lines[lines.length - 1]) lines.pop();
  return lines;
}

const n = (x) => String(Math.round(x * 100) / 100);
const rgb = (c) => c.map(n).join(' ');

/**
 * d : { title, event, name, facts: [[libellé, valeur]], hero: { date, time, note }, side: [[libellé, valeur]],
 *       qr: tableau de lignes de booléens, qr_caption, steps_title, steps: [[heure, quoi, où]], notes_title, notes, footer }
 * Rend les octets du fichier.
 */
export function convocationPdf(d) {
  const pages = [];
  let ops; let y;
  const newPage = () => { ops = []; pages.push(ops); y = H - M; };
  const need = (h) => { if (y - h < M + 24) newPage(); };
  const rect = (x, yy, w, h, color) => ops.push(`${rgb(color)} rg ${n(x)} ${n(yy)} ${n(w)} ${n(h)} re f`);
  const put = (raw, x, yy, size, { bold = false, color = INK } = {}) => ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${rgb(color)} rg ${n(x)} ${n(yy)} Td (${raw.replace(/[\\()]/g, '\\$&')}) Tj ET`);
  const block = (text, x, size, max, opt = {}) => { for (const l of wrap(text, size, max, opt.bold)) { need(size * 1.4); y -= size * 1.4; put(l, x, y, size, opt); } };

  newPage();
  // en-tête
  put('INES', M, y - 20, 24, { bold: true, color: BLUE });
  const by = pdfText('par OMAS Externat');
  put(by, W - M - width(by, 10), y - 18, 10, { color: GREY });
  y -= 34; rect(M, y, W - 2 * M, 2, BLUE); y -= 12;
  block(d.title, M, 22, W - 2 * M, { bold: true });
  block(d.event, M, 12, W - 2 * M, { color: GREY });
  y -= 10;
  block(d.name, M, 16, W - 2 * M, { bold: true });
  y -= 12;

  // encadré : date et heure de convocation, avec le numéro ou le groupe à droite
  const sideW = d.side?.length ? 120 : 0;
  const heroMax = W - 2 * M - 40 - sideW;
  const note = d.hero.note ? wrap(d.hero.note, 10.5, heroMax) : [];
  const dates = wrap(d.hero.date, 16, heroMax, true);
  const boxH = Math.max(34 + dates.length * 21 + 40 + note.length * 14, 30 + (d.side?.length || 0) * 42);
  need(boxH);
  rect(M, y - boxH, W - 2 * M, boxH, BLUE);
  let hy = y - 22;
  dates.forEach((l) => { hy -= 4; put(l, M + 20, hy - 8, 16, { bold: true, color: WHITE }); hy -= 17; });
  put(pdfText(d.hero.time), M + 20, hy - 26, 30, { bold: true, color: WHITE }); hy -= 34;
  note.forEach((l) => { hy -= 14; put(l, M + 20, hy, 10.5, { color: WHITE }); });
  (d.side || []).forEach(([k, v], i) => {
    const x = W - M - sideW; const sy = y - 26 - i * 42;
    put(pdfText(k), x, sy, 9.5, { color: WHITE });
    put(pdfText(v), x, sy - 19, 16, { bold: true, color: WHITE });
  });
  y -= boxH + 14;

  // lieu et autres repères, QR code à droite
  const top = y; const qrSize = d.qr ? 92 : 0;
  const factMax = W - 2 * M - (d.qr ? qrSize + 24 : 0);
  for (const [k, v] of d.facts || []) { if (!v) continue; block(k, M, 9.5, factMax, { color: GREY }); block(v, M, 12, factMax, { bold: true }); y -= 6; }
  if (d.qr) {
    const cell = qrSize / d.qr.length; const x0 = W - M - qrSize;
    d.qr.forEach((row, r) => row.forEach((on, c) => { if (on) rect(x0 + c * cell, top - 4 - (r + 1) * cell, cell + 0.05, cell + 0.05, [0, 0, 0]); }));
    const cap = pdfText(d.qr_caption || ''); put(cap, x0 + (qrSize - width(cap, 9)) / 2, top - qrSize - 17, 9, { color: GREY });
    y = Math.min(y, top - qrSize - 24);
  }

  const heading = (t) => { need(44); y -= 12; block(t, M, 14, W - 2 * M, { bold: true, color: BLUE }); y -= 6; };
  if (d.steps?.length) {
    heading(d.steps_title);
    for (const [t, what, where] of d.steps) {
      const a = wrap(what, 11, where ? 250 : 370, true); const b = where ? wrap(where, 11, 120) : [];
      const h = Math.max(a.length, b.length) * 14 + 4;
      need(h);
      put(pdfText(t), M, y - 12, 11);
      a.forEach((l, i) => put(l, M + 125, y - 12 - i * 14, 11, { bold: true }));
      b.forEach((l, i) => put(l, M + 385, y - 12 - i * 14, 11, { color: GREY }));
      y -= h; rect(M, y, W - 2 * M, 0.6, LINE);
    }
  }
  if (d.notes) { heading(d.notes_title); block(d.notes, M, 11, W - 2 * M); }

  pages.forEach((p, i) => {
    ops = p;
    const f = pdfText(`${d.footer || ''}${pages.length > 1 ? ` Page ${i + 1} sur ${pages.length}.` : ''}`);
    put(f, M, M - 12, 8.5, { color: GREY });
  });

  // assemblage : un caractère vaut un octet, les positions se comptent donc en longueur de texte
  const objs = [];
  const kids = pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ');
  objs.push('<< /Type /Catalog /Pages 2 0 R /Lang (fr-FR) >>', `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  for (const f of ['Helvetica', 'Helvetica-Bold']) objs.push(`<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`);
  pages.forEach((p, i) => {
    const s = p.join('\n');
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`,
      `<< /Length ${s.length} >>\nstream\n${s}\nendstream`);
  });
  let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const at = objs.map((o, i) => { const pos = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return pos; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(out, (ch) => ch.charCodeAt(0));
}

export const pdfName = (kind, person) => `convocation-${kind}-${pdfText(`${person.last_name || ''}-${person.first_name || ''}`).normalize('NFD').replace(/[^A-Za-z0-9-]+/g, '').toLowerCase().replace(/^-+|-+$/g, '') || 'ines'}.pdf`;

export function downloadPdf(filename, data) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(new Blob([convocationPdf(data)], { type: 'application/pdf' }));
  a.href = url; a.download = filename;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

const yearDate = (iso) => { const s = new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); return s.charAt(0).toUpperCase() + s.slice(1); };
const footer = () => `Éditée le ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}. Si ton créneau change, télécharge la nouvelle convocation dans ton espace INES.`;

// ECOS : C est la réponse de /me/convocation, qr la grille du QR code d'émargement (facultative)
export function ecosConvocation(C, qr, time) {
  const s = C.schedule; const half = Math.ceil(s.steps.length / 2);
  const step = (st) => [`${time(st.start)} à ${time(st.end)}`, `Station ${st.slot}`, st.room || ''];
  return {
    title: 'Convocation', event: C.exam.name, name: `${C.candidate.first_name} ${C.candidate.last_name}`,
    hero: { date: yearDate(C.day), time: time(s.convocation || s.start), note: `Heure de convocation. Passage de ${time(s.start)} à ${time(s.end)}${s.debrief ? `, puis débrief et correction jusqu'à ${time(s.debrief.end)}` : ''}.` },
    side: [['Ton numéro', C.candidate.number || ''], ['Série et place', `${C.series} / ${C.seat}`]],
    facts: [['Lieu', C.place], ['Accueil', C.welcome]],
    qr, qr_caption: 'À montrer à l\'accueil',
    steps_title: 'Ton parcours',
    steps: [...s.steps.slice(0, half).map(step), ...(s.pause ? [[time(s.pause.start), 'Pause, changement de circuit', '']] : []), ...s.steps.slice(half).map(step),
      ...(s.debrief ? [[`${time(s.debrief.start)} à ${time(s.debrief.end)}`, 'Débrief et correction', '']] : [])],
    notes_title: 'À savoir avant de venir', notes: C.instructions || '', footer: footer(),
  };
}

// Journées procédure : R est la réponse de /me/journee. Seule l'heure de convocation est annoncée ; le parcours s'ajoute une fois publié.
export function jpConvocation(R, time, no, qr = null) {
  const steps = [...(R.parcours || []).map((t) => [t.start, `${time(t.start)} à ${time(t.end)}`, `Atelier ${no(t.code)} : ${t.title || ''}${t.etage ? `, ${t.etage}` : ''}`]),
    ...(R.parcours ? R.pauses || [] : []).map((b) => [b.start, `${time(b.start)} à ${time(b.end)}`, b.label])]
    .sort((a, b) => a[0].localeCompare(b[0])).map((r) => r.slice(1));
  return {
    title: 'Convocation', event: R.jp.name, name: `${R.participant.first_name} ${R.participant.last_name}`,
    hero: { date: yearDate(R.slot.day), time: time(R.slot.convocation), note: 'Heure de convocation. Merci d\'être à l\'heure.' },
    side: R.participant.group ? [['Ton groupe', `Groupe ${R.participant.group}`]] : [],
    facts: [['Lieu', R.jp.place], ['Programme', R.jp.n_ateliers ? `${R.jp.n_ateliers} atelier${R.jp.n_ateliers > 1 ? 's' : ''} de ${R.jp.atelier_minutes} minutes` : '']],
    qr, qr_caption: 'À montrer à l\'accueil',
    steps_title: 'Ton parcours', steps, notes: '', footer: footer(),
  };
}
