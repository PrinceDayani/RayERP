import crypto from 'crypto';
import sharp from 'sharp';

/**
 * Marks attendance photos with the SHA-256 of the file the phone uploaded: in the EXIF description,
 * and invisibly in the pixels, which survives apps that strip metadata and recompress (WhatsApp).
 *
 * The pixel mark is the hash's first 64 bits plus a 16-bit checksum. Each 8x8 block carries one bit
 * in one low-frequency DCT coefficient of its brightness, so every bit is repeated across the photo
 * and read back by vote. Cropping or shrinking loses it; an enlarged copy is scaled back to APP_SIDE.
 */
const MARK_BYTES = 8;
const CHECK_BYTES = 2;
const BITS = (MARK_BYTES + CHECK_BYTES) * 8;
const BLOCK = 8;
// Spacing of the two coefficient lattices. A pixel changes by at most about 1 of 255 levels.
const STEP = 12;
// Pure black and white leave the mark no room to go both ways, so the range is narrowed this much.
const HEADROOM = 4;
// Neighbouring rows start at different bits, so a plain area (sky, caption band) never hides one bit.
const ROW_SHIFT = 37;
const MAX_SIDE = 2048;
// Long side of the photos Ray Site uploads (GeoStamp.uploadMaxDimension in the app).
const APP_SIDE = 1024;
const MAX_INPUT_PIXELS = 50_000_000;
const JPEG_QUALITY = 88;
const EXIF_HASH = /RayERP SHA-256 ([a-f\d]{64})/;

// Orthonormal 8x8 DCT basis for horizontal frequency 2: among the least compressed by JPEG, and
// smooth across block edges, so resizing barely weakens it.
const BASIS = Float64Array.from({ length: BLOCK * BLOCK }, (_, i) =>
  (Math.SQRT1_2 / 4) * Math.cos(((2 * (i % BLOCK) + 1) * 2 * Math.PI) / 16)
);

interface Pixels {
  data: Buffer;
  width: number;
  height: number;
}

export interface MarkedPhoto {
  // SHA-256 of the file the phone uploaded
  hash: string;
  image: Buffer;
}

export const sha256 = (data: Buffer): string => crypto.createHash('sha256').update(data).digest('hex');

/** The part of a hash that is hidden in the pixels. */
export const markOf = (hash: string): string => hash.slice(0, MARK_BYTES * 2);

const checksum = (mark: Buffer) => crypto.createHash('sha256').update('ray-photo-mark').update(mark).digest().subarray(0, CHECK_BYTES);

const readPixels = async (image: Buffer, side?: number, withoutEnlargement = true): Promise<Pixels> => {
  let pipeline = sharp(image, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'none' }).rotate();
  if (side) pipeline = pipeline.resize({ width: side, height: side, fit: 'inside', withoutEnlargement });
  const { data, info } = await pipeline
    .flatten({ background: '#ffffff' })
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.channels !== 3) throw new Error(`Unexpected photo channels: ${info.channels}`);
  return { data, width: info.width, height: info.height };
};

/** Calls [visit] with each whole block's top-left byte offset, its bit number and its coefficient. */
const eachBlock = ({ data, width, height }: Pixels, visit: (offset: number, bit: number, coefficient: number) => void) => {
  const columns = Math.floor(width / BLOCK);
  const rows = Math.floor(height / BLOCK);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const offset = (row * BLOCK * width + column * BLOCK) * 3;
      let coefficient = 0;
      for (let i = 0; i < BASIS.length; i++) {
        const p = offset + (Math.floor(i / BLOCK) * width + (i % BLOCK)) * 3;
        coefficient += BASIS[i] * (0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
      }
      visit(offset, (column + row * ROW_SHIFT) % BITS, coefficient);
    }
  }
};

const embed = (pixels: Pixels, mark: string) => {
  const bytes = Buffer.from(mark, 'hex');
  const payload = Buffer.concat([bytes, checksum(bytes)]);
  const { data, width } = pixels;
  for (let i = 0; i < data.length; i++) data[i] = Math.round(HEADROOM + (data[i] * (255 - 2 * HEADROOM)) / 255);
  eachBlock(pixels, (offset, bit, coefficient) => {
    const shift = ((payload[bit >> 3] >> (7 - (bit & 7))) & 1) * (STEP / 2);
    const change = Math.round((coefficient - shift) / STEP) * STEP + shift - coefficient;
    for (let i = 0; i < BASIS.length; i++) {
      const p = offset + (Math.floor(i / BLOCK) * width + (i % BLOCK)) * 3;
      const delta = change * BASIS[i];
      for (let channel = 0; channel < 3; channel++) {
        data[p + channel] = Math.max(0, Math.min(255, Math.round(data[p + channel] + delta)));
      }
    }
  });
};

/** The mark hidden in the pixels, or null when there is none or it is too damaged to read. */
const extract = (pixels: Pixels): string | null => {
  const votes = new Float64Array(BITS);
  eachBlock(pixels, (_offset, bit, coefficient) => {
    votes[bit] += Math.cos((2 * Math.PI * coefficient) / STEP);
  });
  const payload = Buffer.alloc(MARK_BYTES + CHECK_BYTES);
  votes.forEach((vote, bit) => {
    if (vote < 0) payload[bit >> 3] |= 1 << (7 - (bit & 7));
  });
  const mark = payload.subarray(0, MARK_BYTES);
  return checksum(mark).equals(payload.subarray(MARK_BYTES)) ? mark.toString('hex') : null;
};

/** The photo to store, as JPEG, carrying the hash of [upload] in its metadata and pixels. */
export const markPhoto = async (upload: Buffer): Promise<MarkedPhoto> => {
  const hash = sha256(upload);
  const pixels = await readPixels(upload, MAX_SIDE);
  embed(pixels, markOf(hash));
  const image = await sharp(pixels.data, { raw: { width: pixels.width, height: pixels.height, channels: 3 } })
    .withExif({ IFD0: { ImageDescription: `RayERP SHA-256 ${hash}` } })
    .jpeg({ quality: JPEG_QUALITY })
    .toBuffer();
  return { hash, image };
};

/** The mark a photo carries, from its pixels or else its metadata. */
export const readMark = async (image: Buffer): Promise<string | null> => {
  const fromPixels = extract(await readPixels(image)) ?? extract(await readPixels(image, APP_SIDE, false));
  if (fromPixels) return fromPixels;
  const { exif } = await sharp(image).metadata();
  const written = exif && EXIF_HASH.exec(exif.toString('latin1'));
  return written ? markOf(written[1]) : null;
};
