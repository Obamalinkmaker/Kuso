import { test } from 'node:test'; import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const make = (env) => createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'ow-')), 't.sqlite'), QUIET: '1', ...env }));
test('a blank OWNER_PASSWORD never creates an owner with an empty password', async () => {
  const app = make({ OWNER_PASSWORD: '' }); assert.equal(app.db.prepare("SELECT COUNT(*) c FROM users WHERE name_key = 'l0ovyn'").get().c, 0); await app.close();
});
test('a proper OWNER_PASSWORD creates the owner', async () => {
  const app = make({ OWNER_PASSWORD: 'a-real-secret' }); assert.equal(app.db.prepare("SELECT COUNT(*) c FROM users WHERE name_key = 'l0ovyn'").get().c, 1); await app.close();
});
