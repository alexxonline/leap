import { PhotonImage, resize, SamplingFilter } from '@cf-wasm/photon';
import { sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { IMAGE_PROOF_MIME_TYPES, MAX_IMAGE_PROOF_LENGTH, type ProofType } from '@leap/shared';
import { completions } from '../db/schema';

const IMAGE_DATA_URL = new RegExp(
  `^data:(${IMAGE_PROOF_MIME_TYPES.map((t) => t.replace('/', '\\/')).join('|')});base64,([A-Za-z0-9+/]+={0,2})$`,
);

/** Size cap for request bodies that may carry an image proof: the data URL plus some JSON. */
export const PROOF_BODY_LIMIT = MAX_IMAGE_PROOF_LENGTH + 64 * 1024;

/** Width that image proofs are shrunk to once reviewed. */
const REVIEWED_IMAGE_WIDTH = 100;

function decodeBase64(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** File signatures, so a client can't store arbitrary bytes labelled as an image. */
const startsWith = (bytes: Uint8Array, sig: number[], at = 0) => sig.every((b, i) => bytes[at + i] === b);
const ascii = (s: string) => [...s].map((ch) => ch.charCodeAt(0));
const MAGIC: Record<(typeof IMAGE_PROOF_MIME_TYPES)[number], (b: Uint8Array) => boolean> = {
  'image/png': (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  'image/jpeg': (b) => startsWith(b, [0xff, 0xd8, 0xff]),
  'image/gif': (b) => startsWith(b, ascii('GIF87a')) || startsWith(b, ascii('GIF89a')),
  'image/webp': (b) => startsWith(b, ascii('RIFF')) && startsWith(b, ascii('WEBP'), 8),
};

/** Checks that the data URL's bytes really are the image type it claims. */
function hasValidSignature(dataUrl: string): boolean {
  const match = dataUrl.match(IMAGE_DATA_URL);
  if (!match) return false;
  // 16 base64 chars decode to the first 12 bytes, enough for every signature above.
  const head = decodeBase64(match[2]!.slice(0, 16));
  return MAGIC[match[1] as keyof typeof MAGIC](head);
}

const proofSchemas: Record<ProofType, z.ZodType<string>> = {
  text: z.string().trim().min(1, 'Proof is required').max(2000),
  // Only http(s): the URL is rendered as a link, so `javascript:` and friends must never get through.
  link: z
    .string()
    .trim()
    .max(2000)
    .url('Enter a valid URL')
    .refine((v) => /^https?:\/\//i.test(v), 'Link must start with http:// or https://'),
  image: z
    .string()
    .max(MAX_IMAGE_PROOF_LENGTH, 'Image is too large')
    .regex(IMAGE_DATA_URL, 'Image must be a PNG, JPEG, WebP or GIF')
    .refine(hasValidSignature, 'Image content does not match its type'),
};

/** Validates a submitted proof against the mission's proof type. Returns the value to store. */
export function parseProof(type: ProofType | null, proof: string | undefined): string | null {
  if (!type) return null;
  if (proof === undefined || proof === '') {
    throw new HTTPException(400, { message: 'This mission requires proof' });
  }
  const result = proofSchemas[type].safeParse(proof);
  if (!result.success) throw new HTTPException(400, { message: result.error.issues[0]!.message });
  return result.data;
}

/** `completions.proof` without image payloads, for list queries. */
export const listedProof = sql<string | null>`case when ${completions.proofType} = 'image' then null else ${completions.proof} end`;

/** Stored size of an image proof (base64 text is ASCII, so characters = bytes); null when absent. */
export const imageSize = sql<number | null>`case when ${completions.proofType} = 'image' then length(${completions.proof}) end`;

/** Turns a stored image data URL into an HTTP response. */
export function imageResponse(dataUrl: string | null): Response {
  const match = dataUrl?.match(IMAGE_DATA_URL);
  if (!match) throw new HTTPException(404, { message: 'No image proof' });
  return new Response(decodeBase64(match[2]!), {
    headers: {
      'content-type': match[1]!,
      'cache-control': 'private, max-age=3600',
      'x-content-type-options': 'nosniff',
    },
  });
}

/**
 * Shrinks a stored image proof to a small JPEG thumbnail, to save space once it
 * has been reviewed. Returns null when it's already small enough, and throws
 * when the image can't be decoded.
 *
 * On the Workers free plan (10 ms CPU) a large image can exceed the limit and
 * the whole request is killed, which can't be caught here. That's why this runs
 * in its own request after the review is saved: if it dies, nothing is lost.
 */
export function shrinkImageProof(dataUrl: string | null): string | null {
  const match = dataUrl?.match(IMAGE_DATA_URL);
  if (!match) throw new Error('Not an image proof');
  let image: PhotonImage | undefined;
  let small: PhotonImage | undefined;
  try {
    image = PhotonImage.new_from_byteslice(decodeBase64(match[2]!));
    const width = image.get_width();
    if (width <= REVIEWED_IMAGE_WIDTH) return null;
    const height = Math.max(1, Math.round((image.get_height() * REVIEWED_IMAGE_WIDTH) / width));
    small = resize(image, REVIEWED_IMAGE_WIDTH, height, SamplingFilter.Triangle);
    return `data:image/jpeg;base64,${encodeBase64(small.get_bytes_jpeg(80))}`;
  } finally {
    image?.free();
    small?.free();
  }
}
