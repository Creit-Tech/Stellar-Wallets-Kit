/**
 * Browser-safe binary encoding helpers.
 *
 * These replace the JSR `@std/encoding` functions used by the hardware and
 * extension wallet modules (Ledger, Trezor, Varial) so the library no longer
 * depends on JSR specifiers. They only rely on `TextEncoder` and `btoa`,
 * which are available in every supported browser and in Node.js >= 16.
 */

const HEX_ALPHABET = "0123456789abcdef";

function toBytes(data: Uint8Array | string): Uint8Array {
  if (typeof data === "string") return new TextEncoder().encode(data);
  return data;
}

/** Encodes an array of bytes (or a UTF-8 string) into a lowercase hexadecimal string. */
export function encodeHex(data: Uint8Array | string): string {
  const bytes = toBytes(data);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += HEX_ALPHABET[bytes[i] >> 4];
    out += HEX_ALPHABET[bytes[i] & 0x0f];
  }
  return out;
}

function hexCharToValue(char: number): number {
  if (char >= 0x30 && char <= 0x39) return char - 0x30; // 0-9
  if (char >= 0x61 && char <= 0x66) return char - 0x57; // a-f
  if (char >= 0x41 && char <= 0x46) return char - 0x37; // A-F
  throw new RangeError(`Invalid hexadecimal character: ${String.fromCharCode(char)}`);
}

/** Decodes a hexadecimal string into an array of bytes. */
export function decodeHex(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) {
    throw new RangeError("Invalid hexadecimal string: length must be even");
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = (hexCharToValue(hex.charCodeAt(i * 2)) << 4) | hexCharToValue(hex.charCodeAt(i * 2 + 1));
  }
  return bytes;
}

/** Encodes an array of bytes (or a UTF-8 string) into a base64 string. */
export function encodeBase64(data: Uint8Array | string): string {
  const bytes = toBytes(data);
  // Chunked to avoid blowing the argument limit of String.fromCharCode on
  // large payloads (the hard limit is engine specific).
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}
