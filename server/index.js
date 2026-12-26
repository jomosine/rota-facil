import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabase } from './db.js';
import { createAddressesRouter } from './routes/addresses.js';
import { createAuthRouter } from './routes/auth.js';
import { createDriversRouter } from './routes/drivers.js';
import { createRoutesApiRouter } from './routes/routesApi.js';
import { createUtilsRouter } from './routes/utils.js';
import { createAuthService } from './services/auth.js';
import { NominatimQueue } from './services/geoQueueAndCache.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const DEFAULT_DEV_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3001',
  'http://127.0.0.1:3001',
];

function resolveAllowedOrigins(optionsOrigins) {
  if (Array.isArray(optionsOrigins)) {
    return optionsOrigins.map((o) => String(o).trim().replace(/\/+$/, '')).filter(Boolean);
  }
  const envRaw = process.env.CORS_ORIGIN;
  if (typeof envRaw === 'string' && envRaw.trim()) {
    return envRaw
      .split(',')
      .map((o) => o.trim().replace(/\/+$/, ''))
      .filter(Boolean);
  }
  const isProduction = Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production');
  return isProduction ? [] : DEFAULT_DEV_ORIGINS;
}

export function createApp(db, options = {}) {
  const app = express();
  const geoQueue = options.geoQueue || new NominatimQueue(db);
  const authService = options.authService || createAuthService(db, { secret: options.authSecret });
  const isProduction = Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production');
  const authRequired =
    options.authRequired !== undefined
      ? Boolean(options.authRequired)
      : !(process.env.AUTH_DISABLED === 'true' && !isProduction);
  const allowedOrigins = new Set(resolveAllowedOrigins(options.corsOrigins));

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use((req, res, next) => {
    const reqHost = req.headers.host;
    const sameOrigins = reqHost ? new Set([`http://${reqHost}`, `https://${reqHost}`]) : new Set();

    const corsMiddleware = cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        const normalized = origin.replace(/\/+$/, '');
        if (sameOrigins.has(normalized) || allowedOrigins.has(normalized)) {
          return callback(null, true);
        }
        const err = new Error('Origem não permitida pela política de CORS.');
        err.status = 403;
        return callback(err);
      },
      credentials: true,
    });

    return corsMiddleware(req, res, next);
  });

  app.use(express.json({ limit: '5mb' }));

  // Rotas públicas (healthcheck e autenticação)
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      storage: db.storageMode || 'unknown',
      authRequired,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', createAuthRouter(db, authService, { authRequired }));

  // Middleware de autenticação para todas as demais rotas da API
  app.use('/api', async (req, res, next) => {
    if (!authRequired) return next();
    try {
      const user = await authService.getUserFromRequest(req);
      if (!user) {
        return res.status(401).json({
          error: 'Autenticação necessária para acessar este recurso.',
          code: 'UNAUTHORIZED',
        });
      }
      req.user = user;
      return next();
    } catch (err) {
      return next(err);
    }
  });

  app.use('/api', createUtilsRouter(db, geoQueue));
  app.use('/api/addresses', createAddressesRouter(db, geoQueue));
  app.use('/api/drivers', createDriversRouter(db));
  app.use('/api/routes', createRoutesApiRouter(db, options));

  const distDir = path.resolve(__dirname, '..', 'client', 'dist');
  if (options.serveStatic !== false && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((err, _req, res, _next) => {
    if (err?.name === 'MulterError') {
      const msg =
        err.code === 'LIMIT_FILE_SIZE'
          ? 'Arquivo excede o limite máximo de 5 MB.'
          : err.message || 'Erro no upload do arquivo.';
      return res.status(400).json({ error: msg });
    }
    const status = err.status || 500;
    if (status >= 500) {
      console.error('[API Error]', err);
    }
    return res.status(status).json({
      error: err.message || 'Erro interno no servidor.',
    });
  });

  return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT) || 3001;
  const db = await createDatabase();
  const authService = createAuthService(db);
  await authService.ensureBootstrapAdmin();
  const app = createApp(db, { authService });
  app.listen(port, () => {
    console.log(`Servidor RotaFácil rodando em http://localhost:${port}`);
  });
}
