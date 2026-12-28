/* Full Android sync chain — A.R.J.
   One command from a fresh clone to a patched Android project:
     1. stage the shared web code into mobile/www
     2. generate the Android project if it does not exist yet
        (mobile/android is git-ignored, so a fresh clone has none)
     3. cap sync android
     4. patch-android.mjs — strips the template INTERNET permission,
        forces cleartext/backup off, installs the home-screen widget,
        and stamps the version. Without this step a locally built APK
        silently keeps INTERNET, Auto Backup, the template version,
        and no widget, contradicting the offline design.
   Every step must succeed; a failure stops the chain loudly instead
   of leaving a half-synced, unpatched project that still builds. */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const mobile = join(here, '..');
const isWindows = process.platform === 'win32';

function run(label, command, args) {
  console.log('> ' + label);
  const result = spawnSync(command, args, {
    cwd: mobile, stdio: 'inherit', shell: isWindows,
  });
  if (result.error) {
    console.error('Android sync failed at "' + label + '": ' + result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error('Android sync failed at "' + label + '" (exit ' + result.status + ').');
    process.exit(result.status || 1);
  }
}

// Prefer the locally installed Capacitor CLI (npm ci) so the chain
// works offline and at the pinned version; fall back to npx.
const localCap = join(mobile, 'node_modules', '.bin', isWindows ? 'cap.cmd' : 'cap');
const cap = existsSync(localCap)
  ? { command: localCap, prefix: [] }
  : { command: isWindows ? 'npx.cmd' : 'npx', prefix: ['cap'] };
const runCap = (label, args) => run(label, cap.command, [...cap.prefix, ...args]);

run('stage web code', process.execPath, [join(here, 'stage-web.mjs')]);
if (!existsSync(join(mobile, 'android'))) {
  runCap('cap add android (first run)', ['add', 'android']);
}
runCap('cap sync android', ['sync', 'android']);
run('patch Android project', process.execPath, [join(here, 'patch-android.mjs')]);
console.log('Android project synced and patched.');
