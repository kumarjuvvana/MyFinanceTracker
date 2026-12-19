import { execSync } from 'node:child_process';

const BASE = 'd1ff74605c935e53d430251b6bed4a3212281415';
const BRANCH = 'claude/reminders-inspect';
const FILES = ['src/App.tsx', 'src/components/MultiSelect.tsx'];

const run = (cmd) => execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

try {
  run('git config user.name "github-actions"');
  run('git config user.email "actions@github.com"');
  const branchSha = run('git rev-parse HEAD');
  run('git fetch origin main');
  const mainSha = run('git rev-parse origin/main');
  console.log('branch', branchSha, 'main', mainSha);

  if (mainSha !== BASE) {
    console.log('MERGE_ABORTED: main has changed since this branch was created; nothing pushed.');
  } else {
    run('git checkout -B claude-merge origin/main');
    run(`git checkout ${branchSha} -- ${FILES.join(' ')}`);
    run('git commit -m "feat(reminders): multiselect Status and Category filters on Notes & reminders"');
    console.log(run('git push origin claude-merge:main 2>&1'));
    console.log('MERGE_OK', run('git rev-parse HEAD'));
    run(`git checkout -f ${BRANCH}`);
  }
} catch (error) {
  console.log('MERGE_FAIL', String(error.stderr || error.message || error));
  try { run(`git checkout -f ${BRANCH}`); } catch {}
}
