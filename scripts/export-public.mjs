// Copies the committed tree into a new folder for a public repo, without anything personal, generated or local,
// then scans the copy.
// Usage: node scripts/export-public.mjs <empty-or-new-folder> [git-ref, default HEAD]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import picomatch from 'picomatch';

const [target, ref = 'HEAD'] = process.argv.slice(2);
if (!target) {
  console.error('Usage: node scripts/export-public.mjs <folder> [git-ref]');
  process.exit(1);
}
const out = resolve(target);
const repo = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const rel = relative(repo, out);
if (!(isAbsolute(rel) || rel === '..' || rel.startsWith(`..${sep}`))) {
  console.error('Export to a folder outside this repo.');
  process.exit(1);
}
if (existsSync(out) && readdirSync(out).length) {
  console.error(`${out} is not empty.`);
  process.exit(1);
}

const LEAVE_OUT = [
  '**/.claude/**',
  'test-results/**',
  'screenshots/**',
  'dist/**',
  '**/*.local',
  '**/*[.-]local.*',
  '**/overdocs.config*local*',
  'overdocs.config*.json',
  '**/*.settings.json',
  '**/.env*',
  'scripts/_*',
];
const leaveOut = picomatch(LEAVE_OUT, { dot: true });

const files = execFileSync('git', ['ls-tree', '-r', '-z', '--name-only', ref], { cwd: repo, encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);
const kept = files.filter((f) => !leaveOut(f));
for (const file of kept) {
  const dest = join(out, file);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, execFileSync('git', ['show', `${ref}:${file}`], { cwd: repo, maxBuffer: 64 * 1024 * 1024 }));
}
console.log(`Copied ${kept.length} of ${files.length} files from ${ref} to ${out}.`);
for (const f of files.filter((f) => leaveOut(f))) console.log(`left out ${f}`);

try {
  execFileSync(process.execPath, [join(repo, 'scripts/scan.mjs'), out], { stdio: 'inherit', cwd: repo });
} catch {
  console.error('The scan found something: fix it in this repo, commit, and export again.');
  process.exit(1);
}
console.log(`Next: read every file once, then in ${out}: git init, git add -A, git commit.`);
