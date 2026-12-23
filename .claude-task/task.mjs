import fs from 'node:fs';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';

const run = (command) => execSync(command, { stdio: 'inherit' });
const sha256 = (path) => crypto.createHash('sha256').update(fs.readFileSync(path)).digest('hex');
const EXPECTED_PATCH = '4af17e66e50e4e76cc136ce3fd1fc63c9a3850c6ed0b25f9ac8a0af7c8208dea';
const EXPECTED_CSS = 'f704bccd2c9565c44d94123b6d58ab023823adce3a10bbe7dc4e65213a7a4581';

try {
  for (const file of ['changes.patch', 'extra.css']) fs.copyFileSync('.claude-task/' + file, '/tmp/' + file);
  const patchOk = sha256('/tmp/changes.patch') === EXPECTED_PATCH;
  const cssOk = sha256('/tmp/extra.css') === EXPECTED_CSS;
  if (!patchOk || !cssOk) {
    const lines = fs.readFileSync('/tmp/changes.patch', 'utf8').split('\n');
    const blocks = [];
    for (let i = 0; i < lines.length; i += 10) blocks.push(crypto.createHash('sha1').update(lines.slice(i, i + 10).join('\n')).digest('hex').slice(0, 6));
    throw new Error('INTEGRITY_MISMATCH patchOk=' + patchOk + ' cssOk=' + cssOk + ' blocks=' + blocks.join(','));
  }
  console.log('INTEGRITY_OK');
  run('git config user.name github-actions');
  run('git config user.email actions@github.com');
  run('git fetch origin main');
  run('git checkout -f -B publish-tmp origin/main');
  run('git apply --unidiff-zero --whitespace=nowarn /tmp/changes.patch');
  fs.appendFileSync('src/styles.css', fs.readFileSync('/tmp/extra.css', 'utf8'));
  if (!fs.existsSync('node_modules')) run('npm ci --no-audit --no-fund');
  run('npx tsc -b');
  run('git add src');
  run('git commit -m "feat: usage panel uses the master key; clear message after saving a default view"');
  run('git push origin publish-tmp:main');
  console.log('PUSHED_TO_MAIN');
} catch (error) {
  console.log('PUSH_FAILED: ' + error.message);
} finally {
  try { execSync('git checkout -f claude/save-feedback', { stdio: 'inherit' }); } catch {}
}
