// Lists the licences of every package a built site or the CLI uses, and fails on one that is not on the list
// below. Packages whose licence asks for a notice must be named in NOTICE.
// Usage: node scripts/licenses.mjs [--all]   (--all also lists each package)
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ALLOWED = new Set(['MIT', 'ISC', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'CC0-1.0', 'Unlicense', 'BlueOak-1.0.0', 'Python-2.0', 'MIT-0',
  // Copyleft per file only: fine for a dependency used as it is, here Vite's CSS tool (lightningcss).
  'MPL-2.0']);
// Allowed, but their notice has to ship with the site.
const NOTICE = new Set(['EPL-2.0', 'OFL-1.1']);

// Packages whose package.json names no licence, read from their licence file.
const FROM_LICENSE_FILE = { khroma: 'MIT' };

const listing = execSync('npm ls --omit=dev --all --parseable', { encoding: 'utf8' });
const dirs = [...new Set(listing.split(/\r?\n/).filter(Boolean).slice(1))];

const licenceOf = (pkg) => {
  const l = pkg.license ?? pkg.licenses;
  if (Array.isArray(l)) return l.map((x) => x.type ?? x).join(' OR ');
  return typeof l === 'object' && l ? l.type : (l ?? FROM_LICENSE_FILE[pkg.name] ?? 'UNKNOWN');
};
// "(MIT OR Apache-2.0)" is fine when any choice is allowed; "MIT AND X" needs every part.
const ok = (expr, set) => {
  const clean = expr.replace(/[()]/g, '');
  if (clean.includes(' OR ')) return clean.split(' OR ').some((p) => ok(p.trim(), set));
  return clean.split(' AND ').every((p) => set.has(p.trim()));
};

const byLicence = new Map();
const problems = [];
const notices = [];
for (const dir of dirs) {
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const licence = licenceOf(pkg);
  const name = `${pkg.name}@${pkg.version}`;
  byLicence.set(licence, [...(byLicence.get(licence) ?? []), name]);
  if (ok(licence, ALLOWED)) continue;
  if (ok(licence, new Set([...ALLOWED, ...NOTICE]))) notices.push(`${name} (${licence})`);
  else problems.push(`${name} (${licence})`);
}

const all = process.argv.includes('--all');
console.log(`${dirs.length} packages used at run time:`);
for (const [licence, names] of [...byLicence].sort((a, b) => b[1].length - a[1].length)) {
  console.log(`  ${licence}: ${names.length}${all ? `\n    ${names.join('\n    ')}` : ''}`);
}
if (notices.length) console.log(`Need a notice in NOTICE:\n  ${notices.join('\n  ')}`);
if (problems.length) {
  console.error(`Not on the allowed list, check before releasing:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
