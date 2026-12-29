import fs from 'node:fs';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';

const run = (command) => execSync(command, { stdio: 'inherit' });
const sha256 = (path) => crypto.createHash('sha256').update(fs.readFileSync(path)).digest('hex');
const EXPECTED_PATCH = '5de18f28aa1175f99116c190efe4d56acb8fd06c735b369749b7743ec6003380';
const EXPECTED_CSS = '801e3de1583b882ba113f25b47d3a230e3d337e18e4d0bc5f9421a2fec1f172d';

try {
  for (const file of ['changes.patch', 'extra.css']) fs.copyFileSync('.claude-task/' + file, '/tmp/' + file);
  const patchOk = sha256('/tmp/changes.patch') === EXPECTED_PATCH;
  const cssOk = sha256('/tmp/extra.css') === EXPECTED_CSS;
  if (!patchOk || !cssOk) {
    const lines = fs.readFileSync('/tmp/changes.patch', 'utf8').split('\n');
    const blocks = [];
    for (let i = 0; i < lines.length; i += 5) blocks.push(crypto.createHash('sha1').update(lines.slice(i, i + 5).join('\n')).digest('hex').slice(0, 6));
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
  run('git commit -m "feat: Bank analytics - savings accounts totals per account"');
  run('git push origin publish-tmp:main');
  console.log('PUSHED_TO_MAIN');
} catch (error) {
  console.log('PUSH_FAILED: ' + error.message);
} finally {
  try { execSync('git checkout -f claude/savings-card', { stdio: 'inherit' }); } catch {}
}
