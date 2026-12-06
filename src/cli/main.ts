import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { configFilePath } from '../build/config-file.ts';
import { hubViteConfig } from '../build/vite-config.ts';
import { checkCommand } from './check.ts';
import { summarizeCommand } from './summarize.ts';

const HELP = `Usage: overdocs <command> [options]

  dev [--port n] [--host]   Site with live reload, and the Edit hub and Review pages
  build [--out dir]         Static site, in dist/ unless --out says otherwise
  preview [--port n]        Serves the built site
  summarize [...]           LLM texts; see the guide for --pages, --plain, --glossary, --diagrams
  check [--strict]          Fails on repos that cannot be read, dead links and unreviewed AI text

The hub's config is overdocs.config.ts in this folder, or the file OVERDOCS_CONFIG names.`;

// The folder with index.html: the repo root when run from source (src/cli), the package root when installed (lib/cli).
function appRoot(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  while (!existsSync(resolve(dir, 'index.html'))) {
    const up = dirname(dir);
    if (up === dir) throw new Error('Could not find the Overdocs app (index.html).');
    dir = up;
  }
  return dir;
}

const option = (args: string[], name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

export async function main(argv: string[]): Promise<void> {
  const [command, ...args] = argv;
  if (!['dev', 'build', 'preview', 'summarize', 'check'].includes(command ?? '')) {
    console.log(HELP);
    if (command && command !== 'help' && command !== '--help') process.exitCode = 1;
    return;
  }

  const configFile = configFilePath();
  if (!existsSync(configFile)) {
    console.error(`No ${configFile}. Add an overdocs.config.ts here, or set OVERDOCS_CONFIG.`);
    process.exit(1);
  }
  if (command === 'summarize') return summarizeCommand(args);
  if (command === 'check') return checkCommand(args);
  const out = option(args, '--out');
  const port = option(args, '--port');
  const config = {
    ...(await hubViteConfig({ appRoot: appRoot(), configFile, ...(out && { outDir: resolve(out) }) })),
    configFile: false as const,
  };
  const server = { ...(port && { port: Number(port), strictPort: true }), ...(args.includes('--host') && { host: true }) };
  const vite = await import('vite');
  if (command === 'build') {
    await vite.build(config);
  } else if (command === 'preview') {
    (await vite.preview({ ...config, preview: server })).printUrls();
  } else {
    const dev = await vite.createServer({ ...config, server });
    await dev.listen();
    dev.printUrls();
  }
}
