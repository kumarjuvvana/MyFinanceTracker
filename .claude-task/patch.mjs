import fs from 'node:fs';

const file = 'src/lib/data.ts';
let src = fs.readFileSync(file, 'utf8');

const from = '/^[a-zA-Z0-9-]{1,80}$/.test(key)';
const to = '/^[a-zA-Z0-9.-]{1,80}$/.test(key)';
const count = src.split(from).length - 1;
if (count !== 1) {
  console.log(`PATCH_FAIL saved view key pattern: expected 1 match, found ${count}`);
  console.log('PATCH_ABORTED (file left unchanged)');
} else {
  fs.writeFileSync(file, src.replace(from, () => to));
  console.log('patched saved view key pattern');
  console.log('PATCH_OK');
}
