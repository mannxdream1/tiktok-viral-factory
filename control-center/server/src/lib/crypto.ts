// All cryptography uses WebCrypto (crypto.subtle / crypto.getRandomValues).

const enc = new TextEncoder();
const dec = new TextDecoder();

export function b64urlEncode(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlDecode(s: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error("bad base64url");
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function randomBytes(n: number): Uint8Array {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return b;
}

/** Random opaque token, 32 bytes of entropy, base64url. */
export function randomToken(prefix: string): string {
  return prefix + b64urlEncode(randomBytes(32));
}

// Unambiguous alphabet: no I, L, O, 0 or 1 (31 symbols). Rejection sampling avoids modulo bias.
export const PAIR_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** 8-character one-time pairing code (~39.6 bits of entropy). */
export function randomPairingCode(): string {
  const n = PAIR_ALPHABET.length;
  const limit = 256 - (256 % n);
  let out = "";
  while (out.length < 8) {
    for (const b of randomBytes(16)) {
      if (b < limit && out.length < 8) out += PAIR_ALPHABET[b % n];
    }
  }
  return out;
}

export function normalizePairingCode(code: string): string {
  return code.toUpperCase().replace(/[\s-]/g, "");
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Constant-time string comparison (compares SHA-256 digests so lengths never leak). */
export async function timingSafeEqualStr(a: string, b: string): Promise<boolean> {
  const [da, db] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  return timingSafeEqualBytes(new Uint8Array(da), new Uint8Array(db));
}

export function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

// ---- ULID-like ids -------------------------------------------------------
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function newId(now = Date.now()): string {
  let time = "";
  let t = now;
  for (let i = 0; i < 10; i++) {
    time = CROCKFORD[t % 32] + time;
    t = Math.floor(t / 32);
  }
  let rand = "";
  for (const b of randomBytes(16)) rand += CROCKFORD[b & 31];
  return time + rand;
}

// ---- HS256 JWT -------------------------------------------------------------
const keyCache = new Map<string, Promise<CryptoKey>>();

function hmacKey(secret: string): Promise<CryptoKey> {
  let k = keyCache.get(secret);
  if (!k) {
    k = crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
      "sign",
      "verify",
    ]);
    keyCache.set(secret, k);
  }
  return k;
}

export const JWT_ISSUER = "mmannxdream-control-center";

export interface AccessClaims {
  iss: string;
  sub: string;
  role: "owner" | "viewer";
  sid: string;
  scopes: string[];
  iat: number;
  exp: number;
  jti: string;
}

export async function signJwt(claims: AccessClaims, secret: string): Promise<string> {
  const header = b64urlEncode(enc.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const payload = b64urlEncode(enc.encode(JSON.stringify(claims)));
  const data = `${header}.${payload}`;
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(data));
  return `${data}.${b64urlEncode(new Uint8Array(sig))}`;
}

/** Returns the claims, or null if the token is malformed, forged or expired. */
export async function verifyJwt(token: string, secret: string, nowSec = Math.floor(Date.now() / 1000)): Promise<AccessClaims | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [h, p, s] = parts as [string, string, string];
  try {
    const header = JSON.parse(dec.decode(b64urlDecode(h)));
    if (!header || header.alg !== "HS256" || (header.typ !== undefined && header.typ !== "JWT")) return null;
    // crypto.subtle.verify compares the MAC in constant time.
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), b64urlDecode(s), enc.encode(`${h}.${p}`));
    if (!ok) return null;
    const claims = JSON.parse(dec.decode(b64urlDecode(p))) as AccessClaims;
    if (claims.iss !== JWT_ISSUER) return null;
    if (typeof claims.exp !== "number" || claims.exp <= nowSec) return null;
    if (typeof claims.sub !== "string" || typeof claims.sid !== "string") return null;
    if (claims.role !== "owner" && claims.role !== "viewer") return null;
    if (!Array.isArray(claims.scopes)) return null;
    return claims;
  } catch {
    return null;
  }
}
