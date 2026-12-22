// Token có chữ ký HMAC-SHA256 (khoá lấy từ Secret Manager: oauth-signing-key).
// Dùng cho access token của connector và cookie phiên của trang /approve, /halt.

import { createHmac, createHash, timingSafeEqual, randomBytes } from 'node:crypto';

const b64u = (buf) => Buffer.from(buf).toString('base64url');

export function signToken(payload, key) {
  const body = b64u(JSON.stringify(payload));
  const sig = b64u(createHmac('sha256', key).update(body).digest());
  return `${body}.${sig}`;
}

/** Trả payload nếu chữ ký đúng và chưa hết hạn (payload.exp tính bằng giây), ngược lại null. */
export function verifyToken(token, key, { nowSec = Math.floor(Date.now() / 1000), typ } = {}) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = createHmac('sha256', key).update(body).digest();
  let given;
  try {
    given = Buffer.from(sig, 'base64url');
  } catch {
    return null;
  }
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
  if (typ && payload.typ !== typ) return null;
  return payload;
}

export function randomToken(bytes = 32) {
  return randomBytes(bytes).toString('base64url');
}

/** Lưu refresh token / code dưới dạng băm, không lưu bản gốc. */
export function hashToken(t) {
  return createHash('sha256').update(String(t)).digest('hex');
}

export function pkceS256(verifier) {
  return createHash('sha256').update(verifier).digest('base64url');
}
