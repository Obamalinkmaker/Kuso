// One-command setup: node scripts/setup.mjs   (or: npm run setup)
// Checks Node, creates .env from .env.example, asks for an owner password, installs dependencies. Safe to run again.
import { existsSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

const [maj, min] = process.versions.node.split('.').map(Number);
if (maj < 22 || (maj === 22 && min < 13)) { console.error(`Node ${process.versions.node} is too old. Kuso needs Node 22.13 or newer: https://nodejs.org`); process.exit(1); }
console.log('Node ' + process.versions.node + ' OK');

let fresh = false;
if (!existsSync('.env')) { if (!existsSync('.env.example')) { console.error('.env.example is missing. Run this from the Kuso folder (the one with package.json).'); process.exit(1); } copyFileSync('.env.example', '.env'); fresh = true; console.log('Created .env'); } else console.log('.env already exists (left alone)');

if (fresh && stdin.isTTY) {
  const rl = createInterface({ input: stdin, output: stdout });
  const pw = (await rl.question('Set a private owner password for L0ovyn (at least 8 characters; Enter to skip owner creation): ')).trim(); rl.close();
  if (pw) {
    if (pw.length < 8) console.log('Too short; owner account remains disabled. Set OWNER_PASSWORD in .env later.');
    else { let env = readFileSync('.env', 'utf8'); env = /^OWNER_PASSWORD=.*$/m.test(env) ? env.replace(/^OWNER_PASSWORD=.*$/m, () => 'OWNER_PASSWORD=' + pw) : env + '\nOWNER_PASSWORD=' + pw + '\n'; writeFileSync('.env', env); console.log('Owner password saved to .env'); }
  } else console.log('No owner password set; owner account remains disabled until OWNER_PASSWORD is configured.');
}

console.log('Installing dependencies (needs internet, can take a minute)…');
const win = process.platform === 'win32';
const r = spawnSync(win ? 'npm.cmd' : 'npm', ['install'], { stdio: 'inherit', shell: win });
if (r.status !== 0) { console.error('\nnpm install failed. If you see "running scripts is disabled" on Windows PowerShell, run:\n  Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned\nthen run this again. Or use Command Prompt.'); process.exit(r.status || 1); }
console.log('\nDone. Start Kuso with:  npm start   then open http://localhost:3000\nOwner login (proxy): L0ovyn + the password from .env');
