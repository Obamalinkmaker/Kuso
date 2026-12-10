// `npm run migrate` applies any pending migrations to the configured database and lists what ran.
import { loadConfig, ROOT } from './config.js';
import { openDb } from './db.js';
import { join } from 'node:path';
const cfg = loadConfig();
const { applied } = openDb(cfg.dbPath, join(ROOT, 'migrations'));
console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date.');
console.log('Database:', cfg.dbPath);
