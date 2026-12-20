import fs from 'node:fs';
import { execSync } from 'node:child_process';

const run = (command) => execSync(command, { stdio: 'inherit' });

try {
  fs.copyFileSync('.claude-task/changes.patch', '/tmp/changes.patch');
  run('git config user.name github-actions');
  run('git config user.email actions@github.com');
  run('git fetch origin main');
  run('git checkout -f -B publish-tmp origin/main');
  run('git apply --unidiff-zero --whitespace=nowarn /tmp/changes.patch');
  if (!fs.existsSync('node_modules')) run('npm ci --no-audit --no-fund');
  run('npx tsc -b');
  run('git add src');
  run('git commit -m "feat: multi-select filters (Electricity, Service, Devotional, Meals, Recipes, Meal logs)"');
  run('git push origin publish-tmp:main');
  console.log('PUSHED_TO_MAIN');
} catch (error) {
  console.log('PUSH_FAILED: ' + error.message);
} finally {
  try { execSync('git checkout -f claude/multiselect-filters-p6', { stdio: 'inherit' }); } catch {}
}
