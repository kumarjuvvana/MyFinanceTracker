import fs from 'node:fs';
import { execSync } from 'node:child_process';

try {
  execSync('git apply --unidiff-zero --whitespace=nowarn .claude-task/changes.patch', { stdio: 'inherit' });
  console.log('PATCH_APPLIED');
  fs.rmSync('.claude-task/changes.patch');
  fs.rmSync('.claude-task/task.mjs');
} catch (error) {
  console.log('PATCH_FAILED: ' + error.message);
}
