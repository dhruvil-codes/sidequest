import crypto from 'node:crypto';

const CIPHER_ALGO = 'aes-256-gcm';
const VERSION_PREFIX = 'v1';

export function generateState(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function generateSessionId(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Generates an RFC 7636 PKCE code_verifier (64 URL-safe chars, within 43-128).
 */
export function generateCodeVerifier(): string {
  return crypto.randomBytes(48).toString('base64url');
}

/**
 * Computes RFC 7636 S256 code_challenge = base64url(sha256(code_verifier)).
 */
export function computeCodeChallengeS256(verifier: string): string {
  return crypto.createHash('sha256').update(verifier, 'ascii').digest('base64url');
}

/**
 * Stable per-account key derived from Context.dev [organization_id, user.id].
 */
export function computeUid(organizationId: string, userId: string): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify([organizationId, userId]), 'utf8')
    .digest('hex');
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    // Perform a dummy equal-length comparison to keep timing uniform before returning false.
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Encrypts a secret token with AES-256-GCM using a fresh 12-byte IV and `uid` as AAD.
 * Storage format: v1:<iv_b64url>:<authTag_b64url>:<ciphertext_b64url>
 */
export function encryptToken(plaintext: string, key: Buffer, uid: string): string {
  if (key.length !== 32) {
    throw new Error('Encryption key must be 32 bytes');
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(CIPHER_ALGO, key, iv);
  cipher.setAAD(Buffer.from(uid, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${VERSION_PREFIX}:${iv.toString('base64url')}:${authTag.toString('base64url')}:${ciphertext.toString('base64url')}`;
}

/**
 * Decrypts a token encrypted by encryptToken, enforcing exact `uid` AAD match.
 */
export function decryptToken(encoded: string, key: Buffer, uid: string): string {
  if (key.length !== 32) {
    throw new Error('Decryption key must be 32 bytes');
  }
  const parts = encoded.split(':');
  if (parts.length !== 4 || parts[0] !== VERSION_PREFIX) {
    throw new Error('Invalid encrypted token format');
  }
  const [, ivStr, tagStr, ctStr] = parts;
  const iv = Buffer.from(ivStr, 'base64url');
  const authTag = Buffer.from(tagStr, 'base64url');
  const ciphertext = Buffer.from(ctStr, 'base64url');
  if (iv.length !== 12 || authTag.length !== 16) {
    throw new Error('Invalid encrypted token parameters');
  }
  const decipher = crypto.createDecipheriv(CIPHER_ALGO, key, iv);
  decipher.setAAD(Buffer.from(uid, 'utf8'));
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString('utf8');
}
