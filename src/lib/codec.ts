import aesjs from 'aes-js';

/** C# BinaryWriter header that Silksong writes before the base64 payload. */
export const SAVE_HEADER = new Uint8Array([
  0, 1, 0, 0, 0, 255, 255, 255, 255, 1, 0, 0, 0, 0, 0, 0, 0, 6, 1, 0, 0, 0,
]);

/** 32-byte AES-256 key used by Hollow Knight: Silksong for local save files. */
const SAVE_KEY = new TextEncoder().encode('UKu52ePUBwetZ9wNX88o54dnfKRu0T1l');

export type SaveCodecErrorCode =
  | 'too-short'
  | 'bad-header'
  | 'bad-length'
  | 'bad-base64'
  | 'bad-cipher'
  | 'bad-padding'
  | 'bad-utf8'
  | 'bad-json';

export class SaveCodecError extends Error {
  code: SaveCodecErrorCode;
  constructor(code: SaveCodecErrorCode, message: string) {
    super(message);
    this.name = 'SaveCodecError';
    this.code = code;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function pkcs7Pad(data: Uint8Array): Uint8Array {
  const pad = 16 - (data.length % 16);
  const out = new Uint8Array(data.length + pad);
  out.set(data);
  out.fill(pad, data.length);
  return out;
}

function pkcs7Unpad(data: Uint8Array): Uint8Array {
  if (data.length === 0 || data.length % 16 !== 0) {
    throw new SaveCodecError('bad-padding', 'Ukuran ciphertext tidak kelipatan 16 byte.');
  }
  const pad = data[data.length - 1];
  if (pad < 1 || pad > 16) {
    throw new SaveCodecError(
      'bad-padding',
      'Padding PKCS7 tidak valid. File mungkin rusak atau bukan save Silksong.',
    );
  }
  for (let i = data.length - pad; i < data.length; i++) {
    if (data[i] !== pad) {
      throw new SaveCodecError(
        'bad-padding',
        'Padding PKCS7 tidak valid. File mungkin rusak atau bukan save Silksong.',
      );
    }
  }
  return data.subarray(0, data.length - pad);
}

function writeVarint(value: number): Uint8Array {
  const out: number[] = [];
  let v = value >>> 0;
  do {
    let byte = v & 0x7f;
    v >>>= 7;
    if (v !== 0) byte |= 0x80;
    out.push(byte);
  } while (v !== 0);
  return new Uint8Array(out);
}

function readVarint(bytes: Uint8Array, offset: number): { value: number; next: number } {
  let value = 0;
  let shift = 0;
  let pos = offset;
  for (let i = 0; i < 5; i++) {
    if (pos >= bytes.length) {
      throw new SaveCodecError('bad-length', 'Panjang payload pada header terpotong.');
    }
    const byte = bytes[pos++];
    value |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return { value: value >>> 0, next: pos };
    shift += 7;
  }
  throw new SaveCodecError('bad-length', 'Panjang payload pada header tidak valid.');
}

/**
 * Menghapus header C#, membaca varint panjang, lalu mengembalikan byte base64.
 * Format: 22 byte header + LEB128(base64 length) + base64(AES ciphertext) + 0x0b
 */
export function extractPayload(fileBytes: Uint8Array): Uint8Array {
  if (fileBytes.length < SAVE_HEADER.length + 3) {
    throw new SaveCodecError('too-short', 'File terlalu kecil untuk menjadi save Silksong.');
  }
  for (let i = 0; i < SAVE_HEADER.length; i++) {
    if (fileBytes[i] !== SAVE_HEADER[i]) {
      throw new SaveCodecError(
        'bad-header',
        'Header file tidak dikenali. Pastikan ini file save Silksong (.dat) yang asli.',
      );
    }
  }
  const { value: payloadLength, next } = readVarint(fileBytes, SAVE_HEADER.length);
  if (next + payloadLength + 1 !== fileBytes.length) {
    throw new SaveCodecError(
      'bad-length',
      'Panjang payload di header tidak cocok dengan ukuran file. File mungkin terpotong.',
    );
  }
  if (fileBytes[fileBytes.length - 1] !== 0x0b) {
    throw new SaveCodecError('bad-length', 'Penanda akhir file (0x0b) tidak ditemukan.');
  }
  return fileBytes.subarray(next, next + payloadLength);
}

/** Mendekripsi byte file .dat menjadi teks JSON. */
export function decodeSaveText(fileBytes: Uint8Array): string {
  const payload = extractPayload(fileBytes);
  let base64 = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < payload.length; i += CHUNK) {
    base64 += String.fromCharCode(...payload.subarray(i, i + CHUNK));
  }
  if (base64.length === 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new SaveCodecError('bad-base64', 'Payload base64 di dalam file tidak valid.');
  }
  let ciphertext: Uint8Array;
  try {
    ciphertext = base64ToBytes(base64);
  } catch {
    throw new SaveCodecError('bad-base64', 'Payload base64 di dalam file tidak valid.');
  }
  if (ciphertext.length === 0 || ciphertext.length % 16 !== 0) {
    throw new SaveCodecError('bad-cipher', 'Ukuran ciphertext AES tidak valid.');
  }
  let plain: Uint8Array;
  try {
    const aes = new aesjs.ModeOfOperation.ecb(SAVE_KEY);
    plain = pkcs7Unpad(aes.decrypt(ciphertext));
  } catch (err) {
    if (err instanceof SaveCodecError) throw err;
    throw new SaveCodecError('bad-cipher', 'Gagal mendekripsi payload AES-256-ECB.');
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(plain);
  } catch {
    throw new SaveCodecError(
      'bad-utf8',
      'Hasil dekripsi bukan teks UTF-8 yang valid. Save mungkin rusak.',
    );
  }
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  // Validasi cepat bahwa isinya JSON; error detail ditangani pemanggil.
  try {
    JSON.parse(text);
  } catch {
    throw new SaveCodecError('bad-json', 'Isi save yang didekripsi bukan JSON yang valid.');
  }
  return text;
}

/** Mengenkripsi teks JSON menjadi byte file .dat siap dimainkan. */
export function encodeSaveText(jsonText: string): Uint8Array {
  const plain = new TextEncoder().encode(jsonText);
  const padded = pkcs7Pad(plain);
  const aes = new aesjs.ModeOfOperation.ecb(SAVE_KEY);
  const ciphertext = aes.encrypt(padded);
  const base64Bytes = new TextEncoder().encode(bytesToBase64(ciphertext));
  const lengthBytes = writeVarint(base64Bytes.length);
  const out = new Uint8Array(
    SAVE_HEADER.length + lengthBytes.length + base64Bytes.length + 1,
  );
  out.set(SAVE_HEADER, 0);
  out.set(lengthBytes, SAVE_HEADER.length);
  out.set(base64Bytes, SAVE_HEADER.length + lengthBytes.length);
  out[out.length - 1] = 0x0b;
  return out;
}

/** Encode a save object with the same compact JSON formatting Silksong uses. */
export function encodeSaveObject(data: unknown): Uint8Array {
  return encodeSaveText(JSON.stringify(data));
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
