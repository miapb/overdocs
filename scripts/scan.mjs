// Looks for things that must not be published: tokens and keys, personal home paths, internal host names and
// private terms such as an employer's or a customer's name. The private terms come from the OVERDOCS_SCAN_TERMS
// variable (comma-separated) and from .scan-terms.local (one per line), so they never sit in the repo themselves.
// A line that holds "scan:allow" is skipped.
// Usage: node scripts/scan.mjs [folder]   (default: the files git tracks here)
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.argv[2] ?? '.';

const RULES = [
  ['GitHub token', /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})/],
  ['GitLab token', /\bglpat-[A-Za-z0-9_-]{20,}/],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ['LLM API key', /\bsk-(ant-|or-|proj-)?[A-Za-z0-9_-]{24,}/],
  ['Private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['JSON web token', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\./],
  ['Personal path', /\b[A-Za-z]:[\\/]+Users[\\/]+(?!Public\b)[^\\/\s'"`]+|\/(?:Users|home)\/(?!runner\b)[a-z][\w.-]+\//],
  ['Internal host', /\b[a-z0-9-]+(\.[a-z0-9-]+)*\.(internal|intranet|intra|corp|lan)\b/i],
];

const fileTerms = existsSync('.scan-terms.local') ? readFileSync('.scan-terms.local', 'utf8').split(/\r?\n/) : [];
const terms = [...(process.env.OVERDOCS_SCAN_TERMS ?? '').split(','), ...fileTerms]
  .map((t) => t.trim())
  .filter((t) => t && !t.startsWith('#'));
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
for (const term of terms) RULES.push(['Private term', new RegExp(`(?<![\\w])${escapeRegExp(term)}(?![\\w])`, 'i')]);

const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist']);
const BINARY = /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|otf|pdf|zip|gz|tgz)$/i;

function listFiles(dir) {
  if (existsSync(join(dir, '.git'))) {
    return execFileSync('git', ['ls-files', '-z'], { cwd: dir, encoding: 'utf8' }).split('\0').filter(Boolean);
  }
  const out = [];
  const walk = (d) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(join(d, entry.name));
      } else out.push(relative(dir, join(d, entry.name)).replaceAll('\\', '/'));
    }
  };
  walk(dir);
  return out;
}

const findings = [];
const files = listFiles(root);
for (const file of files) {
  const path = join(root, file);
  for (const [name, re] of RULES) if (name === 'Private term' && re.test(file)) findings.push(`${file}: ${name} in the file name`);
  if (BINARY.test(file) || !existsSync(path) || statSync(path).size > 5_000_000) continue;
  const lines = readFileSync(path, 'utf8').split('\n');
  lines.forEach((line, i) => {
    if (line.includes('scan:allow')) return;
    for (const [name, re] of RULES) if (re.test(line)) findings.push(`${file}:${i + 1}: ${name}`);
  });
}

console.log(`Scanned ${files.length} files${terms.length ? ` for ${terms.length} private terms and` : ' for'} secrets, personal paths and internal hosts.`);
if (!terms.length) console.log('No private terms given: set OVERDOCS_SCAN_TERMS or write .scan-terms.local to check for names.');
if (findings.length) {
  // Only where it was found: printing the match would leak it into a CI log.
  for (const f of findings) console.error(f);
  console.error(`${findings.length} finding(s).`);
  process.exit(1);
}
console.log('Nothing found.');
