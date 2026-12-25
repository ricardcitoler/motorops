import PDFDocument from 'pdfkit';

/** Draws the logo at the top left and returns the height at which the document's text starts. */
export function drawLogo(doc: PDFKit.PDFDocument, logo: Uint8Array | null | undefined): number {
  if (!logo) return 50;
  doc.image(Buffer.from(logo), 50, 40, { fit: [180, 48] });
  return 102;
}

/** Does the PDF generator accept it? Checked on upload so that a broken logo does not prevent issuing invoices. */
export function isUsableLogo(bytes: Buffer): boolean {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return false;
  try {
    drawLogo(new PDFDocument(), bytes);
    return true;
  } catch {
    return false;
  }
}
