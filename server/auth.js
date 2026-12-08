import crypto from 'node:crypto';

export const COOKIE_NAME = 'jp_admin';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 horas
const SECRET_ENV = process.env.ADMIN_SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || '';

let fallbackSecret = '';
function sessionSecret() {
  if (SECRET_ENV) return SECRET_ENV;
  if (!fallbackSecret) fallbackSecret = crypto.randomBytes(32).toString('hex');
  return fallbackSecret;
}

function sign(payload) {
  return crypto.createHmac('sha256', sessionSecret()).update(payload).digest('hex');
}

/* Token con firma HMAC: no necesita estado en servidor (serverless-safe). */
export function createSession() {
  const expires = Date.now() + SESSION_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ exp: expires })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function getSession(token) {
  if (!token || typeof token !== 'string') return null;
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  const expected = sign(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.exp || data.exp < Date.now()) return null;
    return token;
  } catch {
    return null;
  }
}

/* Con tokens firmados no hay revocación en servidor: el cliente borra la cookie.
   La expiración (12 h) limita la ventana. */
export function destroySession() {}

export function clearAllSessions() {}

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash };
}

export function verifyPassword(password, salt, expectedHash) {
  try {
    const actual = crypto.scryptSync(String(password), String(salt), 64);
    const expected = Buffer.from(String(expectedHash), 'hex');
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
