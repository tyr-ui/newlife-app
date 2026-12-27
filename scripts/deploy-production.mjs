import { spawnSync } from 'node:child_process';
import {loadLedgerBuildEnv} from './ledger-web-config.mjs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
const project = 'shinseikatsu-a8922';
const root = fileURLToPath(new URL('../', import.meta.url));
const cli = join(root, 'node_modules/firebase-tools/lib/bin/firebase.js');
const mode = process.argv[2];
if (!['--check', '--deploy', '--hosting-only'].includes(mode) || process.argv.length !== 3) throw new Error('Use --check, --deploy or --hosting-only');
const debug = mkdtempSync(join(tmpdir(), 'newlife-deploy-'));
const env = { ...process.env, FIREBASE_DEBUG_PATH: debug };
function run(args, json = false, e = env) {
  const result = spawnSync(process.execPath, [cli, ...args, '--project', project, '--non-interactive', ...(json ? ['--json'] : [])], {
    cwd: root, env: e, encoding: 'utf8', stdio: json ? ['ignore', 'pipe', 'pipe'] : 'inherit',
  });
  if (result.error || result.status !== 0) throw new Error('Firebase command failed: ' + args[0]);
  if (!json) return;
  const response = JSON.parse(result.stdout);
  if (response.status !== 'success') throw new Error('Firebase command failed: ' + args[0]);
  return response.result;
}
try {
  const apps = run(['apps:list','WEB'], true);
  if (!Array.isArray(apps) || apps.length !== 1 || !/^1:\d+:web:[0-9a-f]+$/i.test(apps[0].appId)) throw new Error('Expected exactly one registered Web app');
  const appId = apps[0].appId;
  const config = run(['apps:sdkconfig','WEB',appId], true)?.sdkConfig;
  if (config?.projectId !== project || config.appId !== appId || !config.apiKey || config.authDomain !== project + '.firebaseapp.com') throw new Error('Firebase config mismatch');
  const databases = run(['firestore:databases:list'], true);
  const db = databases?.find(d => d.name === 'projects/' + project + '/databases/(default)');
  if (!db || db.type !== 'FIRESTORE_NATIVE' || ![undefined, 'DATABASE_EDITION_UNSPECIFIED', 'STANDARD'].includes(db.databaseEdition)) throw new Error('Expected default Standard Firestore');
  const sites = run(['hosting:sites:list'], true)?.sites;
  if (!Array.isArray(sites) || !sites.some(s => s.name === 'projects/' + project + '/sites/' + project || s.site === project || s.siteId === project || s.name?.endsWith('/sites/' + project))) throw new Error('Expected dedicated default Hosting site');
  console.log('Firebase Web app, database and Hosting target checked: ' + project);
  const ledgerEnv=await loadLedgerBuildEnv();
  if (mode === '--deploy' || mode === '--hosting-only') {
    const build = spawnSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit', env: { ...env, ...ledgerEnv,
      VITE_FIREBASE_API_KEY: config.apiKey, VITE_FIREBASE_APP_ID: appId, VITE_FIREBASE_PROJECT_ID: project,
      VITE_FIREBASE_AUTH_DOMAIN: project + '.web.app',
      // Web Push: sender id from the registered app; VAPID public key from
      // the FIREBASE_VAPID_PUBLIC_KEY Actions variable (empty = push off).
      VITE_FIREBASE_MESSAGING_SENDER_ID: config.messagingSenderId || '',
      VITE_FIREBASE_VAPID_KEY: process.env.FIREBASE_VAPID_PUBLIC_KEY || '',
    }});
    if (build.error || build.status !== 0) throw new Error('Build failed');
    run(['target:apply','hosting','newlife',project]);
    if(mode==='--deploy')run(['deploy','--config','firebase.production.example.json','--only','firestore:rules,firestore:indexes']);
    run(['deploy','--config','firebase.production.example.json','--only','hosting:newlife']);
  }
} finally {
  rmSync(debug, { recursive: true, force: true });
}
