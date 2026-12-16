/**
 * Headless order database & security verification runner.
 * Runs inside `firebase emulators:exec` with demo project, never live Firebase.
 * Does NOT touch or terminate port 9002 dev server.
 */
import { spawn } from 'node:child_process';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  console.error('ERROR: Missing required Firebase emulator environment variables.');
  console.error('Run this script via: npx firebase-tools emulators:exec --project demo-buildbot-qr --config firebase.qr-test.json --only firestore,auth "node execution/verify_order_database.mjs"');
  process.exit(1);
}

const env = {
  ...process.env,
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'demo-buildbot-qr',
  NEXT_PUBLIC_FIREBASE_API_KEY: 'fake-api-key',
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: 'localhost',
  NEXT_PUBLIC_FIREBASE_APP_ID: 'demo-qr-app',
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: 'demo-buildbot-qr.appspot.com',
  NEXT_PUBLIC_FIREBASE_USE_EMULATORS: 'true',
  NODE_ENV: 'test',
};

const run = (args) =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      env,
      stdio: 'inherit',
      windowsHide: true,
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Test process exited with code ${code}`));
    });
  });

console.log('Running headless order security integration tests...');
await run(['node_modules/tsx/dist/cli.mjs', '--test', 'tests/order-security.integration.ts']);

console.log('Running headless order item image integration tests...');
await run(['node_modules/tsx/dist/cli.mjs', '--test', 'tests/order-images.integration.ts']);

console.log('Running headless order expiration integration tests...');
await run(['node_modules/tsx/dist/cli.mjs', '--test', 'tests/order-expiration.integration.ts']);

console.log('Running headless order queries and operational counts integration tests...');
await run(['node_modules/tsx/dist/cli.mjs', '--test', 'tests/order-queries.integration.ts']);

console.log('Running headless builder catalog cache and pagination integration tests...');
await run(['node_modules/tsx/dist/cli.mjs', '--test', 'tests/builder-catalog.integration.ts']);

if (process.argv.includes('--include-qr')) {
  console.log('Running QR inventory integration tests...');
  await run(['node_modules/tsx/dist/cli.mjs', '--test', 'tests/qr-inventory.integration.ts']);
}

console.log('All verification steps succeeded.');

