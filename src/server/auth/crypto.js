/**
 * SLDM Kanban — Web Crypto Primitives (Cloudflare Workers & Node.js 20+)
 * Zero native dependencies. Uses standard globalThis.crypto.subtle.
 */

/**
 * Encodes a Uint8Array as URL-safe Base64 without padding.
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function base64UrlEncode(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/**
 * Generates a cryptographically random URL-safe token.
 * 32 bytes = 256 bits of entropy (43 base64url chars).
 * @param {number} [byteLength=32]
 * @returns {string}
 */
export function generateOpaqueToken(byteLength = 32) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

/**
 * Computes a lowercase 64-character hex SHA-256 digest of a UTF-8 string.
 * Raw session cookies and OAuth state tokens are hashed before DB storage
 * so a database read/backup never leaks active session credentials.
 * @param {string} value
 * @returns {Promise<string>}
 */
export async function sha256Hex(value) {
  const encoded = new TextEncoder().encode(String(value));
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
  const hashBytes = new Uint8Array(hashBuffer);
  let hex = '';
  for (let i = 0; i < hashBytes.length; i += 1) {
    hex += hashBytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Computes an RFC 7636 PKCE S256 code_challenge from a code_verifier.
 * @param {string} codeVerifier
 * @returns {Promise<string>}
 */
export async function pkceCodeChallengeS256(codeVerifier) {
  const encoded = new TextEncoder().encode(codeVerifier);
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
  return base64UrlEncode(new Uint8Array(hashBuffer));
}

/**
 * Constant-time string comparison to prevent timing side-channels on CSRF checks.
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
export function timingSafeEqualString(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  const aBytes = new TextEncoder().encode(a);
  const bBytes = new TextEncoder().encode(b);
  if (aBytes.length !== bBytes.length || aBytes.length === 0) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < aBytes.length; i += 1) {
    diff |= aBytes[i] ^ bBytes[i];
  }
  return diff === 0;
}
