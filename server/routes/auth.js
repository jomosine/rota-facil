import { Router } from 'express';
import { authLoginSchema, authSetupSchema, validateBody } from '../validation.js';

const MAX_LOGIN_ATTEMPTS = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

export function createAuthRouter(db, authService, options = {}) {
  const router = Router();
  const authRequired = options.authRequired !== false;
  const loginAttempts = new Map();

  function getClientKey(req) {
    const forwarded = req.headers?.['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      return forwarded.split(',')[0].trim();
    }
    return req.socket?.remoteAddress || 'unknown';
  }

  function isRateLimited(key) {
    const now = Date.now();
    const record = loginAttempts.get(key);
    if (!record) return false;
    const recent = record.filter((ts) => now - ts < LOGIN_WINDOW_MS);
    if (recent.length === 0) {
      loginAttempts.delete(key);
      return false;
    }
    loginAttempts.set(key, recent);
    return recent.length >= MAX_LOGIN_ATTEMPTS;
  }

  function recordFailedAttempt(key) {
    const now = Date.now();
    const recent = (loginAttempts.get(key) || []).filter((ts) => now - ts < LOGIN_WINDOW_MS);
    recent.push(now);
    loginAttempts.set(key, recent);
  }

  function clearAttempts(key) {
    loginAttempts.delete(key);
  }

  router.get('/me', async (req, res) => {
    const hasUsers = await authService.hasAnyUser();
    if (!authRequired) {
      return res.json({
        authenticated: true,
        authRequired: false,
        setupRequired: false,
        user: { id: 0, name: 'Local', email: 'local@rotafacil', role: 'admin' },
      });
    }

    const user = await authService.getUserFromRequest(req);
    return res.json({
      authenticated: Boolean(user),
      authRequired: true,
      setupRequired: !hasUsers,
      user: user || null,
    });
  });

  router.post('/setup', async (req, res) => {
    const parsed = validateBody(authSetupSchema, req.body);
    if (!parsed.ok) {
      return res.status(400).json({ error: parsed.error, details: parsed.details });
    }

    const { name, email, password } = parsed.data;
    const passwordHash = await authService.hashPassword(password);

    try {
      const created = await db.transaction(async (tx) => {
        const countRow = await tx.get('SELECT COUNT(*) AS total FROM users WHERE active = 1');
        if (Number(countRow?.total || 0) > 0) {
          const err = new Error('O acesso administrativo já foi configurado. Faça login.');
          err.status = 409;
          throw err;
        }
        const info = await tx.run(
          'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
          [name, email, passwordHash, 'admin']
        );
        return tx.get('SELECT id, name, email, role FROM users WHERE id = ?', [
          Number(info.lastInsertRowid),
        ]);
      });

      const token = await authService.signSessionToken(created);
      authService.setSessionCookie(req, res, token);
      return res.status(201).json({ user: created, token });
    } catch (err) {
      if (err.status === 409) {
        return res.status(409).json({ error: err.message });
      }
      return res.status(500).json({ error: err.message || 'Erro ao configurar conta inicial.' });
    }
  });

  router.post('/login', async (req, res) => {
    const key = getClientKey(req);
    if (isRateLimited(key)) {
      return res.status(429).json({
        error: 'Muitas tentativas de login. Aguarde alguns minutos e tente novamente.',
      });
    }

    const parsed = validateBody(authLoginSchema, req.body);
    if (!parsed.ok) {
      return res.status(400).json({ error: parsed.error, details: parsed.details });
    }

    const { email, password } = parsed.data;
    const userRow = await db.get(
      'SELECT id, name, email, role, password_hash FROM users WHERE email = ? AND active = 1',
      [email]
    );

    const valid = userRow ? await authService.verifyPassword(password, userRow.password_hash) : false;
    if (!valid || !userRow) {
      recordFailedAttempt(key);
      return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
    }

    clearAttempts(key);
    const user = {
      id: userRow.id,
      name: userRow.name,
      email: userRow.email,
      role: userRow.role,
    };
    const token = await authService.signSessionToken(user);
    authService.setSessionCookie(req, res, token);
    return res.json({ user, token });
  });

  router.post('/logout', (req, res) => {
    authService.clearSessionCookie(req, res);
    return res.json({ ok: true });
  });

  return router;
}
