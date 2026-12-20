import { execSync } from 'node:child_process';
import fs from 'node:fs';

const BRANCH = 'claude/price-automation-v2';
const PATCH_COMMIT = '67bed8c8bdfab30348da11d4208cf3e0bb504538';
const FILES = ['server/asset-price-service.ts', 'api/asset-prices.ts', 'src/App.tsx', 'src/styles.css'];

const log = [];
const run = (cmd) => {
  try {
    return execSync(cmd + ' 2>&1', { encoding: 'utf8', maxBuffer: 200 * 1024 * 1024 }).trim();
  } catch (error) {
    throw new Error(`${cmd}\n${String(error.stdout || '').slice(-3000)}${String(error.stderr || '').slice(-3000)}`);
  }
};
const tail = (text, n = 1500) => text.slice(-n);

try {
  run('git config user.name "github-actions"');
  run('git config user.email "actions@github.com"');

  // Re-apply the already-verified patch script on top of the latest main.
  run(`git fetch --depth=1 origin ${PATCH_COMMIT}`);
  run(`git show ${PATCH_COMMIT}:.claude-task/task.mjs > /tmp/patch.mjs`);
  run('git fetch origin main');
  const mainSha = run('git rev-parse origin/main');
  log.push(`main ${mainSha}`);

  run('git checkout -f -B claude-merge origin/main');
  const patchOut = run('node /tmp/patch.mjs');
  log.push(patchOut);
  if (!patchOut.includes('PATCH_OK')) throw new Error('Patch did not apply cleanly; nothing pushed.');

  run('npm ci');
  const buildOut = run('npm run build');
  log.push('BUILD_OK ' + tail(buildOut, 200).replace(/\s+/g, ' '));

  const changed = run('git status --porcelain');
  log.push('changed:\n' + changed);
  run(`git add ${FILES.join(' ')}`);
  run('git commit -m "feat(price-automation): failure banner, status badges, next run, retry failed types, tolerant price data loader"');

  run('git fetch origin main');
  if (run('git rev-parse origin/main') !== mainSha) throw new Error('main moved during the build; nothing pushed.');
  log.push(run('git push origin claude-merge:main'));
  log.push('MERGE_OK ' + run('git rev-parse HEAD'));
} catch (error) {
  log.push('MERGE_FAIL ' + String(error.message || error));
}

try {
  run('git checkout -f ' + BRANCH);
} catch (error) {
  log.push('RESTORE_FAIL ' + String(error.message || error));
}
fs.mkdirSync('.claude-task', { recursive: true });
fs.writeFileSync('.claude-task/merge-log.txt', log.join('\n') + '\n');
