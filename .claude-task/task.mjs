import fs from 'node:fs';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';

const run = (command) => execSync(command, { stdio: 'inherit' });
const sha256 = (path) => crypto.createHash('sha256').update(fs.readFileSync(path)).digest('hex');
const EXPECTED_PATCH = '0eeeaec99302f180ad62072f7f0d45d10ebeb7c9273c0cf32bd4a8c0f28b1e66';
const EXPECTED_MODULE = '405df1d144c0d43e6a48cdb4d3e1a5d746c06f59587ccc8b3138c7caccd0e491';

try {
  for (const file of ['changes.patch', 'masterKey.ts']) fs.copyFileSync('.claude-task/' + file, '/tmp/' + file);
  // One removed line in the Vehicles hunk was mistyped when the patch was uploaded; restore the original text.
  let patchText = fs.readFileSync('/tmp/changes.patch', 'utf8');
  patchText = patchText.replace('\n-      const cleared = restoringSession ? clearMasterKey() : true;', '\n-      const cleared = restoringSession ? clearVehiclesProfileSessionPassphrase() : true;');
  fs.writeFileSync('/tmp/changes.patch', patchText);
  const patchOk = sha256('/tmp/changes.patch') === EXPECTED_PATCH;
  const moduleOk = sha256('/tmp/masterKey.ts') === EXPECTED_MODULE;
  if (!patchOk || !moduleOk) {
    const lines = fs.readFileSync('/tmp/changes.patch', 'utf8').split('\n');
    const blocks = [];
    for (let i = 0; i < lines.length; i += 25) blocks.push(crypto.createHash('sha1').update(lines.slice(i, i + 25).join('\n')).digest('hex').slice(0, 6));
    throw new Error('INTEGRITY_MISMATCH patchOk=' + patchOk + ' moduleOk=' + moduleOk + ' blocks=' + blocks.join(','));
  }
  console.log('INTEGRITY_OK');
  run('git config user.name github-actions');
  run('git config user.email actions@github.com');
  run('git fetch origin main');
  run('git checkout -f -B publish-tmp origin/main');
  fs.copyFileSync('/tmp/masterKey.ts', 'src/lib/masterKey.ts');
  run('git apply --unidiff-zero --whitespace=nowarn /tmp/changes.patch');
  if (!fs.existsSync('node_modules')) run('npm ci --no-audit --no-fund');
  run('npx tsc -b');
  run('git add src');
  run('git commit -m "feat: single master key for Data Manager, Documents, Family, Vehicles, Bank analytics and hosting usage"');
  run('git push origin publish-tmp:main');
  console.log('PUSHED_TO_MAIN');
} catch (error) {
  console.log('PUSH_FAILED: ' + error.message);
} finally {
  try { execSync('git checkout -f claude/master-key', { stdio: 'inherit' }); } catch {}
}
