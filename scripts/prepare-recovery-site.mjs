import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const callback = 'https://arthurbonetti.github.io/reset-password';
const output = resolve('dist/recovery-site');
const fingerprint = process.env.ANDROID_SIGNING_SHA256;
const teamId = process.env.APPLE_TEAM_ID;

if (fingerprint && !/^(?:[A-Fa-f0-9]{2}:){31}[A-Fa-f0-9]{2}$/.test(fingerprint)) {
  throw new Error('ANDROID_SIGNING_SHA256 deve conter 32 bytes hexadecimais separados por dois-pontos.');
}
if (teamId && !/^[A-Z0-9]{10}$/.test(teamId)) {
  throw new Error('APPLE_TEAM_ID deve conter 10 caracteres alfanuméricos maiúsculos.');
}
if (!process.env.EXPO_PUBLIC_SUPABASE_URL || !(process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY)) {
  throw new Error('Configure EXPO_PUBLIC_SUPABASE_URL e a chave pública do Supabase.');
}

execFileSync('npx', ['--no-install', 'expo', 'export', '--platform', 'web', '--output-dir', output], {
  stdio: 'inherit',
  env: { ...process.env, EXPO_PUBLIC_RECOVERY_URL: callback },
});
const wellKnown = resolve(output, '.well-known');
mkdirSync(wellKnown, { recursive: true });
rmSync(resolve(wellKnown, 'assetlinks.json'), { force: true });
rmSync(resolve(wellKnown, 'apple-app-site-association'), { force: true });
writeFileSync(resolve(output, '.nojekyll'), '');
if (fingerprint) {
  writeFileSync(resolve(wellKnown, 'assetlinks.json'), JSON.stringify([{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: {
      namespace: 'android_app',
      package_name: 'com.arthurbonetti.NextWatch',
      sha256_cert_fingerprints: [fingerprint.toUpperCase()],
    },
  }], null, 2) + '\n');
}
if (teamId) {
  writeFileSync(resolve(wellKnown, 'apple-app-site-association'), JSON.stringify({
    applinks: { apps: [], details: [{ appID: `${teamId}.com.arthurbonetti.NextWatch`, paths: ['/reset-password'] }] },
  }, null, 2) + '\n');
}
console.log(`Site preparado em ${output}`);
if (!fingerprint) console.log('ANDROID_SIGNING_SHA256 ausente. Associação Android pendente.');
if (!teamId) console.log('APPLE_TEAM_ID ausente. Associação iOS pendente.');
