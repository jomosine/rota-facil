import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);

export const SESSION_COOKIE_NAME = 'rotafacil_session';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 dias
const SCRYPT_KEYLEN = 64;

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN);
  return `scrypt$${salt}$${Buffer.from(derived).toString('hex')}`;
}

export async function verifyPassword(password, storedHash) {
  if (typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  try {
    const derived = Buffer.from(await scryptAsync(password, salt, SCRYPT_KEYLEN));
    const expected = Buffer.from(hashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64url');
}

function base64UrlDecode(str) {
  return Buffer.from(String(str), 'base64url').toString('utf8');
}

export function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

export function createAuthService(db, options = {}) {
  let cachedSecret = options.secret || process.env.AUTH_SECRET || null;
  let secretPromise = null;

  async function getSecret() {
    if (cachedSecret) return cachedSecret;
    if (!secretPromise) {
      secretPromise = (async () => {
        const existing = await db.get('SELECT value FROM app_settings WHERE key = ?', [
          'auth_secret',
        ]);
        if (existing?.value) {
          cachedSecret = existing.value;
          return cachedSecret;
        }
        const generated = crypto.randomBytes(32).toString('hex');
        await db.run(
          "INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))",
          ['auth_secret', generated]
        );
        const stored = await db.get('SELECT value FROM app_settings WHERE key = ?', [
          'auth_secret',
        ]);
        cachedSecret = stored?.value || generated;
        if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
          console.warn(
            '[RotaFácil] AUTH_SECRET não configurada; usando segredo gerado automaticamente no banco.'
          );
        }
        return cachedSecret;
      })().finally(() => {
        secretPromise = null;
      });
    }
    return secretPromise;
  }

  async function signSessionToken(user) {
    const secret = await getSecret();
    const now = Math.floor(Date.now() / 1000);
    const payload = {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role || 'admin',
      iat: now,
      exp: now + SESSION_TTL_SECONDS,
    };
    const encodedPayload = base64UrlEncode(JSON.stringify(payload));
    const sig = crypto.createHmac('sha256', secret).update(encodedPayload).digest('base64url');
    return `${encodedPayload}.${sig}`;
  }

  async function verifySessionToken(token) {
    if (!token || typeof token !== 'string') return null;
    const dotIdx = token.indexOf('.');
    if (dotIdx <= 0) return null;
    const encodedPayload = token.slice(0, dotIdx);
    const sig = token.slice(dotIdx + 1);
    if (!encodedPayload || !sig) return null;

    const secret = await getSecret();
    const expectedSig = crypto
      .createHmac('sha256', secret)
      .update(encodedPayload)
      .digest('base64url');

    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    try {
      const payload = JSON.parse(base64UrlDecode(encodedPayload));
      const now = Math.floor(Date.now() / 1000);
      if (!payload?.sub || typeof payload.exp !== 'number' || payload.exp <= now) {
        return null;
      }
      const user = await db.get(
        'SELECT id, name, email, role FROM users WHERE id = ? AND active = 1',
        [Number(payload.sub)]
      );
      return user || null;
    } catch {
      return null;
    }
  }

  function extractTokenFromRequest(req) {
    const authHeader = req.headers?.authorization;
    if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
      return authHeader.slice(7).trim();
    }
    const cookies = parseCookies(req.headers?.cookie);
    return cookies[SESSION_COOKIE_NAME] || null;
  }

  async function getUserFromRequest(req) {
    const token = extractTokenFromRequest(req);
    if (!token) return null;
    return verifySessionToken(token);
  }

  async function hasAnyUser() {
    const row = await db.get('SELECT COUNT(*) AS total FROM users WHERE active = 1');
    return Number(row?.total || 0) > 0;
  }

  async function ensureBootstrapAdmin() {
    const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const password = String(process.env.ADMIN_PASSWORD || '');
    const name = String(process.env.ADMIN_NAME || 'Administrador').trim() || 'Administrador';
    if (!email || password.length < 8) return false;

    const exists = await hasAnyUser();
    if (exists) return false;

    const passwordHash = await hashPassword(password);
    await db.run(
      'INSERT OR IGNORE INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      [name, email, passwordHash, 'admin']
    );
    return true;
  }

  function isSecureRequest(req) {
    return Boolean(
      req.secure ||
        req.headers?.['x-forwarded-proto'] === 'https' ||
        process.env.VERCEL ||
        process.env.NODE_ENV === 'production'
    );
  }

  function setSessionCookie(req, res, token) {
    const attrs = [
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
      'HttpOnly',
      'Path=/',
      'SameSite=Lax',
      `Max-Age=${SESSION_TTL_SECONDS}`,
    ];
    if (isSecureRequest(req)) {
      attrs.push('Secure');
    }
    res.setHeader('Set-Cookie', attrs.join('; '));
  }

  function clearSessionCookie(req, res) {
    const attrs = [
      `${SESSION_COOKIE_NAME}=`,
      'HttpOnly',
      'Path=/',
      'SameSite=Lax',
      'Max-Age=0',
    ];
    if (isSecureRequest(req)) {
      attrs.push('Secure');
    }
    res.setHeader('Set-Cookie', attrs.join('; '));
  }

  return {
    hashPassword,
    verifyPassword,
    signSessionToken,
    verifySessionToken,
    getUserFromRequest,
    hasAnyUser,
    ensureBootstrapAdmin,
    setSessionCookie,
    clearSessionCookie,
  };
}
