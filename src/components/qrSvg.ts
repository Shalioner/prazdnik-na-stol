import qrcode from "qrcode-generator";

export interface QrSvgOptions {
  margin?: number;
  sizePx?: number;
  fg?: string;
  bg?: string;
  title?: string;
}

/**
 * Generates an inline SVG QR code completely offline using MIT-licensed qrcode-generator.
 * Zero network requests, crisp vector edges for A4/A5 printing and mobile screens.
 */
export function renderQrSvg(
  payload: string,
  options: QrSvgOptions = {},
): string {
  const {
    margin = 2,
    sizePx = 112,
    fg = "#111827",
    bg = "#ffffff",
    title = "QR-код списка «Праздник на стол»",
  } = options;

  const qr = qrcode(0, "M");
  qr.addData(payload);
  qr.make();

  const count = qr.getModuleCount();
  const total = count + margin * 2;
  const cells: string[] = [];

  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.isDark(row, col)) {
        cells.push(
          `<rect x="${col + margin}" y="${row + margin}" width="1" height="1" fill="${fg}" />`,
        );
      }
    }
  }

  const safeTitle = title
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${sizePx}" height="${sizePx}" role="img" aria-label="${safeTitle}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${bg}" />${cells.join("")}</svg>`;
}
