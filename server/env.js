import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const APP_ROOT = path.resolve(__dirname, '..');

export function getConfig(env = process.env) {
  const port = Math.max(1, Math.min(65535, Number(env.PORT) || 3457));
  const dbPath = String(env.DB_PATH || path.join(APP_ROOT, 'data', 'game.db'));

  return {
    port,
    dbPath,
  };
}
