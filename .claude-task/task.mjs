import fs from 'node:fs';
import { execSync } from 'node:child_process';

const run = (command) => execSync(command, { stdio: 'inherit' });

try {
  for (const file of ['changes.patch', 'masterKey.ts']) fs.copyFileSync('.claude-task/' + file, '/tmp/' + file);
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
