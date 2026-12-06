import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('Content Security Policy in the starter', () => {
  it('allows the inline script in index.html by its hash', () => {
    const scripts = [...read('index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
    expect(scripts).toHaveLength(1);
    const hash = `'sha256-${createHash('sha256').update(scripts[0]!).digest('base64')}'`;
    for (const file of ['nginx.conf', 'staticwebapp.config.json']) {
      expect(read(`packages/create-overdocs/template/${file}`)).toContain(hash);
    }
  });
});
