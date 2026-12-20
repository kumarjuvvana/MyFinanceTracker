import fs from 'node:fs';
import { execSync } from 'node:child_process';

const run = (command) => execSync(command, { stdio: 'inherit' });

function replaceOnce(source, from, to) {
  const parts = source.split(from);
  if (parts.length !== 2) throw new Error('anchor not unique: ' + from.slice(0, 60));
  return parts.join(to);
}

try {
  for (const file of ['MultiSelect.tsx', 'ms.css']) fs.copyFileSync('.claude-task/' + file, '/tmp/' + file);
  run('git config user.name github-actions');
  run('git config user.email actions@github.com');
  run('git fetch origin main');
  run('git checkout -f -B publish-tmp origin/main');

  fs.copyFileSync('/tmp/MultiSelect.tsx', 'src/components/MultiSelect.tsx');

  let ui = fs.readFileSync('src/components/ui.tsx', 'utf8');
  const guard = 'if (target instanceof Element && target.closest("[data-multiselect]")) return;';
  ui = replaceOnce(ui, 'if (!(target instanceof HTMLElement && target.closest(".date-input-mobile"))) setOpen(false);', guard + '\n        if (!(target instanceof HTMLElement && target.closest(".date-input-mobile"))) setOpen(false);');
  ui = replaceOnce(ui, 'if (target instanceof HTMLButtonElement) setOpen(false);', guard + '\n        if (target instanceof HTMLButtonElement) setOpen(false);');
  fs.writeFileSync('src/components/ui.tsx', ui);

  fs.appendFileSync('src/styles.css', '\n' + fs.readFileSync('/tmp/ms.css', 'utf8'));

  if (!fs.existsSync('node_modules')) run('npm ci --no-audit --no-fund');
  run('npx tsc -b');
  run('git add src');
  run('git commit -m "fix: multi-select stays open in filter drawers; compact responsive dropdown"');
  run('git push origin publish-tmp:main');
  console.log('PUSHED_TO_MAIN');
} catch (error) {
  console.log('PUSH_FAILED: ' + error.message);
} finally {
  try { execSync('git checkout -f claude/multiselect-fix', { stdio: 'inherit' }); } catch {}
}
