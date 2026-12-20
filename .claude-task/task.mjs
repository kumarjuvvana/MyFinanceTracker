import { execSync } from 'node:child_process';
import fs from 'node:fs';

const BRANCH = 'claude/stocks-group-ui';
const FILES = ['src/App.tsx', 'src/styles.css'];

const log = [];
const run = (cmd) => {
  try {
    return execSync(cmd + ' 2>&1', { encoding: 'utf8', maxBuffer: 200 * 1024 * 1024 }).trim();
  } catch (error) {
    throw new Error(`${cmd}\n${String(error.stdout || '').slice(-3000)}${String(error.stderr || '').slice(-3000)}`);
  }
};

try {
  run('git config user.name "github-actions"');
  run('git config user.email "actions@github.com"');
  run('cp .claude-task/patch.mjs /tmp/patch.mjs');
  run('git fetch origin main');
  const mainSha = run('git rev-parse origin/main');
  log.push(`main ${mainSha}`);

  run('git checkout -f -B claude-merge origin/main');
  const patchOut = run('node /tmp/patch.mjs');
  log.push(patchOut);
  if (!patchOut.includes('PATCH_OK')) throw new Error('Patch did not apply cleanly; nothing pushed.');

  run('npm ci');
  const buildOut = run('npm run build');
  log.push('BUILD_OK ' + buildOut.slice(-160).replace(/\s+/g, ' '));

  run(`git add ${FILES.join(' ')}`);
  run('git commit -m "fix(stocks): align grouped holdings header with table columns and show group totals under each column"');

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
