import { createDatabase } from '../server/db.js';
import { createApp } from '../server/index.js';
import { createAuthService } from '../server/services/auth.js';

let appPromise = null;

async function getApp() {
  if (!appPromise) {
    appPromise = (async () => {
      const db = await createDatabase();
      const authService = createAuthService(db);
      await authService.ensureBootstrapAdmin();
      return createApp(db, { serveStatic: false, authService });
    })().catch((err) => {
      appPromise = null;
      throw err;
    });
  }
  return appPromise;
}

export default async function handler(req, res) {
  const app = await getApp();
  return app(req, res);
}
