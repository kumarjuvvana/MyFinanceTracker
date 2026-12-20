import { execSync } from 'node:child_process';
import fs from 'node:fs';

const BASE = 'e3f01babfc28ad7258e11c9f929411ce4ba81566';
const BRANCH = 'claude/automation-ui';
const FILES = ['src/App.tsx', 'src/styles.css', 'api/asset-prices.ts'];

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
    run('git commit -m "feat(asset-manager): 15-row pages and compact controls on the price automation page"');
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
