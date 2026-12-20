// Quick sanity check before deploying: every script parses, and the files the page loads exist.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

let failed = false;
const scripts = ['src/worker.js', ...readdirSync('public/js').map(f => join('public/js', f))];
for (const f of scripts) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); }
  catch (e) { failed = true; console.error(`✗ ${f}\n${e.stderr}`); }
}
const html = readFileSync('public/index.html', 'utf8');
for (const [, src] of html.matchAll(/src="(js\/[^"]+)"/g)) if (!existsSync(join('public', src))) { failed = true; console.error(`✗ index.html loads missing ${src}`); }
for (const f of scripts.filter(f => f.startsWith('public'))) {
  for (const [, imp] of readFileSync(f, 'utf8').matchAll(/from '(\.[^']+)'/g)) {
    const p = join('public/js', imp); if (!existsSync(p)) { failed = true; console.error(`✗ ${f} imports missing ${imp}`); }
  }
}
if (failed) process.exit(1);
console.log(`✓ ${scripts.length} scripts parse and every file the page loads is there`);
