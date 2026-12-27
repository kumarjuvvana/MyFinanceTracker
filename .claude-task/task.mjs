import fs from 'node:fs';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';

const run = (command) => execSync(command, { stdio: 'inherit' });
const sha256 = (path) => crypto.createHash('sha256').update(fs.readFileSync(path)).digest('hex');
const EXPECTED_PATCH = '330f9bcdb97c9f4af254df05bdf0182d6c28d64ac089269486b0901ce2f39912';
const EXPECTED_CSS = 'e1df2dd5461696abef69429a0d10e9ccef45ace5c0b27e27a4fb35a07a41d2db';

function replaceOnce(source, from, to) {
  const parts = source.split(from);
  if (parts.length !== 2) throw new Error('anchor not unique: ' + from.slice(0, 60));
  return parts.join(to);
}

try {
  for (const file of ['changes.patch', 'extra.css']) fs.copyFileSync('.claude-task/' + file, '/tmp/' + file);
  const patchOk = sha256('/tmp/changes.patch') === EXPECTED_PATCH;
  const cssOk = sha256('/tmp/extra.css') === EXPECTED_CSS;
  if (!patchOk || !cssOk) {
    const lines = fs.readFileSync('/tmp/changes.patch', 'utf8').split('\n');
    const blocks = [];
    for (let i = 0; i < lines.length; i += 10) blocks.push(crypto.createHash('sha1').update(lines.slice(i, i + 10).join('\n')).digest('hex').slice(0, 6));
    throw new Error('INTEGRITY_MISMATCH patchOk=' + patchOk + ' cssOk=' + cssOk + ' blocks=' + blocks.join(','));
  }
  console.log('INTEGRITY_OK');
  run('git config user.name github-actions');
  run('git config user.email actions@github.com');
  run('git fetch origin main');
  run('git checkout -f -B publish-tmp origin/main');
  run('git apply --unidiff-zero --whitespace=nowarn /tmp/changes.patch');
  let app = fs.readFileSync('src/App.tsx', 'utf8');
  app = replaceOnce(app, '{ ...entry, completed: true } : entry) }))} /><ProfileMenu', '{ ...entry, completed: true } : entry) }))} onMuteReminder={(id) => update((previous) => ({ ...previous, reminders: (previous.reminders ?? []).map((entry) => entry.id === id ? { ...entry, alerts: false } : entry) }))} /><ProfileMenu');
  fs.writeFileSync('src/App.tsx', app);
  fs.appendFileSync('src/styles.css', fs.readFileSync('/tmp/extra.css', 'utf8'));
  if (!fs.existsSync('node_modules')) run('npm ci --no-audit --no-fund');
  run('npx tsc -b');
  run('git add src');
  run('git commit -m "feat: alerts - show-as-popup switch (default on for new), age cap, summary popup, titles-only popups, Mute, InMails"');
  run('git push origin publish-tmp:main');
  console.log('PUSHED_TO_MAIN');
} catch (error) {
  console.log('PUSH_FAILED: ' + error.message);
} finally {
  try { execSync('git checkout -f claude/alerts-inmails', { stdio: 'inherit' }); } catch {}
}
