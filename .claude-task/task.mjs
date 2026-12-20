import { execSync } from 'node:child_process';
import fs from 'node:fs';

const BASE = '1adafd7eef02717f66702e44b600fc98291d7aad';
const BRANCH = 'claude/schedule-inspect';
const FILES = ['server/asset-price-service.ts'];

const log = [];
const run = (cmd) => {
  try {
    return execSync(cmd + ' 2>&1', { encoding: 'utf8' }).trim();
  } catch (error) {
    throw new Error(`${cmd}\n${error.stdout || ''}${error.stderr || ''}${error.message}`);
  }
};

try {
  run('git config user.name "github-actions"');
  run('git config user.email "actions@github.com"');
  const branchSha = run('git rev-parse HEAD');
  run('git fetch origin main');
  const mainSha = run('git rev-parse origin/main');
  log.push(`branch ${branchSha}`, `main ${mainSha}`);

  if (mainSha !== BASE) {
    log.push('MERGE_ABORTED: main has changed since this branch was created; nothing pushed.');
  } else {
    run('git checkout -f -B claude-merge origin/main');
    run(`git checkout ${branchSha} -- ${FILES.join(' ')}`);
    run('git commit -m "fix(asset-prices): do not let issue records block scheduled price updates"');
    log.push(run('git push origin claude-merge:main'));
    log.push('MERGE_OK ' + run('git rev-parse HEAD'));
  }
} catch (error) {
  log.push('MERGE_FAIL ' + String(error.message || error));
}

try {
  run(`git checkout -f ${BRANCH}`);
} catch (error) {
  log.push('RESTORE_FAIL ' + String(error.message || error));
}
fs.mkdirSync('.claude-task', { recursive: true });
fs.writeFileSync('.claude-task/merge-log.txt', log.join('\n') + '\n');
