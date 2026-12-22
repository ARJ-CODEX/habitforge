/* Patch the Capacitor-generated Android project — A.R.J.
   HabitForge is fully offline: remove the template INTERNET permission,
   force cleartext off, disable Auto Backup (data lives only on this
   device; Google backup would contradict that), and stamp version from
   mobile/package.json so the APK version can never drift from the app. */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(join(here, '..', 'package.json'), 'utf8'));
const [maj, min, pat] = pkg.version.split('.').map(Number);
const versionCode = maj * 10000 + min * 100 + pat;
const manifestPath = join(here, '..', 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
const gradlePath = join(here, '..', 'android', 'app', 'build.gradle');
if (!existsSync(manifestPath) || !existsSync(gradlePath)) {
  console.error('Android project not generated yet — run cap add android first.');
  process.exit(1);
}
let manifest = readFileSync(manifestPath, 'utf8');
manifest = manifest.replace(/\s*<uses-permission[^>]*android\.permission\.INTERNET[^>]*\/>/g, '');
manifest = manifest.replace(/android:usesCleartextTraffic="true"/g, 'android:usesCleartextTraffic="false"');
if (!manifest.includes('usesCleartextTraffic')) {
  manifest = manifest.replace('<application', '<application android:usesCleartextTraffic="false"');
}
manifest = manifest.replace(/android:allowBackup="true"/g, 'android:allowBackup="false"');
if (!manifest.includes('allowBackup')) {
  manifest = manifest.replace('<application', '<application android:allowBackup="false"');
}
// Android 12+ device-transfer / cloud rules must exclude everything too.
manifest = manifest.replace(/\s*android:dataExtractionRules="[^"]*"/g, '');
manifest = manifest.replace(/\s*android:fullBackupContent="[^"]*"/g, '');
manifest = manifest.replace('<application', '<application android:dataExtractionRules="@xml/data_extraction_rules" android:fullBackupContent="@xml/backup_rules"');
import { mkdirSync } from 'node:fs';
const xmlDir = join(here, '..', 'android', 'app', 'src', 'main', 'res', 'xml');
mkdirSync(xmlDir, { recursive: true });
writeFileSync(join(xmlDir, 'data_extraction_rules.xml'),
  '<?xml version="1.0" encoding="utf-8"?>\n<data-extraction-rules><cloud-backup><exclude domain="root" path="."/><exclude domain="file" path="."/><exclude domain="database" path="."/><exclude domain="sharedpref" path="."/><exclude domain="external" path="."/></cloud-backup><device-transfer><exclude domain="root" path="."/><exclude domain="file" path="."/><exclude domain="database" path="."/><exclude domain="sharedpref" path="."/><exclude domain="external" path="."/></device-transfer></data-extraction-rules>\n');
writeFileSync(join(xmlDir, 'backup_rules.xml'),
  '<?xml version="1.0" encoding="utf-8"?>\n<full-backup-content><exclude domain="root" path="."/><exclude domain="file" path="."/><exclude domain="database" path="."/><exclude domain="sharedpref" path="."/><exclude domain="external" path="."/></full-backup-content>\n');
writeFileSync(manifestPath, manifest);
let gradle = readFileSync(gradlePath, 'utf8');
gradle = gradle.replace(/versionCode\s+\d+/, 'versionCode ' + versionCode)
  .replace(/versionName\s+"[^"]*"/, 'versionName "' + pkg.version + '"');
writeFileSync(gradlePath, gradle);
console.log('Android project patched: no INTERNET, cleartext off, backup off, version', pkg.version, '(' + versionCode + ')');
