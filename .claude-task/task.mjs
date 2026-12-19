import { execSync } from 'node:child_process';

const BASE = '1cfa7a87d414bd21b3bef84f88054a5f40d33e00';
const run = (command) => execSync(command, { stdio: 'inherit' });
const out = (command) => execSync(command).toString().trim();

try {
  const sha = out('git rev-parse HEAD');
  run('git config user.name github-actions');
  run('git config user.email actions@github.com');
  run('git fetch origin main');
  // Only publish if main has not moved since this work was based on it.
  run(`git diff --quiet ${BASE} origin/main`);
  run('git checkout -f -B publish-tmp origin/main');
  run(`git checkout ${sha} -- src`);
  run('git commit -m "feat: multi-select filters (Activities, Important dates, Shopping, Products, Archive)"');
  run('git push origin publish-tmp:main');
  console.log('PUSHED_TO_MAIN');
} catch (error) {
  console.log('PUSH_FAILED: ' + error.message);
} finally {
  try { execSync('git checkout -f claude/multiselect-filters', { stdio: 'inherit' }); } catch {}
}
