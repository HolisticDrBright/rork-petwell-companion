import createQrCode from "qrcode-generator";

/**
 * QR codes for printed material. Used for the share link on the Medical ID
 * wallet card, so the bar is "a phone camera reads this off paper": the tests
 * rasterise the SVG below and decode it back to the original text.
 *
 * Input is expected to be a URL. The encoder treats text as single bytes, which
 * is exactly right for a URL and wrong for arbitrary Unicode.
 */

/** The code as a square grid of modules: true is dark. */
export function qrMatrix(text: string): boolean[][] {
  // Level M recovers about 15% damage: enough for a card that lives in a wallet,
  // without making the code so dense that a home printer blurs it.
  const code = createQrCode(0, "M");
  code.addData(text);
  code.make();
  const size = code.getModuleCount();
  return Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_, column) => code.isDark(row, column)));
}

/** White border, in modules. Scanners use it to find the code; the standard asks for four. */
const QUIET_ZONE = 4;

/**
 * The code as a self-contained SVG: one white square and one path of unit
 * squares. No scripts, links or external references, so it is safe to drop
 * into HTML that will be printed or shown to someone signed out.
 */
export function qrSvg(text: string): string {
  const matrix = qrMatrix(text);
  const side = matrix.length + QUIET_ZONE * 2;
  let path = "";
  matrix.forEach((row, y) => row.forEach((dark, x) => {
    if (dark) path += `M${x + QUIET_ZONE} ${y + QUIET_ZONE}h1v1h-1z`;
  }));
  return `<svg data-qr="1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" shape-rendering="crispEdges" role="img" aria-label="QR code">` +
    `<rect width="${side}" height="${side}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}
