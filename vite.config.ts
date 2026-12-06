import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { configFilePath } from './src/build/config-file.ts';
import { hubViteConfig } from './src/build/vite-config.ts';

export default defineConfig(() => hubViteConfig({ appRoot: dirname(fileURLToPath(import.meta.url)), configFile: configFilePath() }));
