import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// What the built site bundles and must carry the notices of: elkjs (EPL-2.0) and the fonts (OFL) ask for their texts.
const BUNDLED = ['mermaid', 'elkjs', '@fontsource-variable/inter', '@fontsource-variable/jetbrains-mono'];
const FILES = ['LICENSE', 'LICENSE.md', 'THIRD_PARTY_NOTICES'];

/** NOTICE and the licence texts of the bundled packages, as one file for the site's root. */
export async function licensesText(): Promise<string> {
  const here = dirname(fileURLToPath(import.meta.url));
  const require = createRequire(import.meta.url);
  // src/build and lib/build both sit two folders below the package root.
  const parts = [await readFile(join(here, '..', '..', 'NOTICE'), 'utf8')];
  for (const name of BUNDLED) {
    const dir = dirname(require.resolve(`${name}/package.json`));
    for (const file of FILES) {
      const path = join(dir, file);
      if (existsSync(path)) parts.push(`${'='.repeat(78)}\n${name}: ${file}\n${'='.repeat(78)}\n\n${await readFile(path, 'utf8')}`);
    }
  }
  return parts.join('\n\n');
}
