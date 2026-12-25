import { inflateSync } from 'node:zlib';

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** The signature canvas measures 900 × 300: enough for one at double or triple resolution. */
const MAX_PIXELS = 4_000_000;

/**
 * Is it a PNG the PDF generator can paint safely? Checked when saving because the signature cannot be
 * changed later: a broken one would leave the receipt without a PDF forever, and 300 KB can take hundreds of MB when
 * decompressed. Only what a canvas exports is accepted: 8 bits per channel, in colour, with or without transparency.
 */
export function isUsableSignature(bytes: Buffer): boolean {
  if (bytes.length > 300_000 || !bytes.subarray(0, 8).equals(PNG_MAGIC)) return false;
  try {
    let header: Buffer | undefined;
    const data: Buffer[] = [];
    for (let pos = 8, type = ''; type !== 'IEND'; ) {
      const end = pos + 8 + bytes.readUInt32BE(pos);
      type = bytes.toString('latin1', pos + 4, pos + 8);
      if (end + 4 > bytes.length) return false;
      if (type === 'IHDR') {
        if (header) return false;
        header = bytes.subarray(pos + 8, end);
      } else if (type === 'IDAT') data.push(bytes.subarray(pos + 8, end));
      else if (['PLTE', 'tRNS', 'acTL', 'fcTL', 'fdAT'].includes(type)) return false;
      pos = end + 4;
    }
    if (!header) return false;
    const [width, height, channels] = [header.readUInt32BE(0), header.readUInt32BE(4), { 2: 3, 6: 4 }[header[9]]];
    if (header[8] !== 8 || !channels || header[12] !== 0 || !width || !height || width * height > MAX_PIXELS) return false;
    const row = 1 + width * channels;
    const pixels = inflateSync(Buffer.concat(data), { maxOutputLength: row * height });
    if (pixels.length !== row * height) return false;
    for (let y = 0; y < height; y++) if (pixels[y * row] > 4) return false;
    return true;
  } catch {
    return false;
  }
}
