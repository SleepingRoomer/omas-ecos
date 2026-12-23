// QR code d'émargement d'une convocation : image pour l'écran, grille de points pour le PDF
export async function checkinQr(url) {
  const mod = await import('./vendor/qrcode.mjs');
  const q = mod.default(0, 'M'); q.addData(url); q.make();
  const size = q.getModuleCount();
  return { svg: q.createSvgTag({ cellSize: 3, margin: 2, scalable: true }),
    grid: Array.from({ length: size }, (_, r) => Array.from({ length: size }, (_, c) => q.isDark(r, c))) };
}
