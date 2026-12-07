import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabase } from './db.js';
import { createAddressesRouter } from './routes/addresses.js';
import { createDriversRouter } from './routes/drivers.js';
import { createRoutesApiRouter } from './routes/routesApi.js';
import { createUtilsRouter } from './routes/utils.js';
import { NominatimQueue } from './services/geoQueueAndCache.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp(db, options = {}) {
  const app = express();
  const geoQueue = options.geoQueue || new NominatimQueue(db);
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));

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
    console.error('[API Error]', err);
    res.status(err.status || 500).json({
      error: err.message || 'Erro interno no servidor.',
    });
  });

  return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT) || 3001;
  const db = await createDatabase();
  const app = createApp(db);
  app.listen(port, () => {
    console.log(`Servidor RotaFácil rodando em http://localhost:${port}`);
  });
}
