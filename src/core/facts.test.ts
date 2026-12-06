import { describe, expect, it } from 'vitest';
import { readFacts } from './facts.ts';

const read = (path: string, content: string) => readFacts('repo', [{ path, content }]);

describe('readFacts', () => {
  it('reads an npm package', () => {
    const { facts } = read(
      'packages/api/package.json',
      JSON.stringify({
        name: '@shop/api',
        version: '1.2.0',
        private: true,
        scripts: { dev: 'vite', test: 'vitest' },
        dependencies: { react: '^19' },
        devDependencies: { vitest: '^5' },
      }),
    );
    expect(facts.packages).toEqual([
      {
        ecosystem: 'npm',
        name: '@shop/api',
        file: 'packages/api/package.json',
        version: '1.2.0',
        description: undefined,
        private: true,
        scripts: ['dev', 'test'],
        dependencies: ['react', 'vitest'],
      },
    ]);
  });

  it('reads requirements files as one private package per folder, unless pyproject.toml is there', () => {
    const { facts } = readFacts('repo', [
      { path: 'requirements.txt', content: '# pinned\npandas==2.2 ; python_version > "3.9"\n-r base.txt\n\npydantic[email]  # models\ngit+https://example.org/x.git#egg=x\nsqlalchemy @ https://example.org/s.whl \\\n    --hash=sha256:ab\n' },
      { path: 'requirements-dev.txt', content: 'pytest\npandas\n' },
      { path: 'tools/pyproject.toml', content: '[project]\nname = "tool"' },
      { path: 'tools/requirements.txt', content: 'ignored' },
    ]);
    expect(facts.packages.map(({ name, file, private: p, dependencies }) => ({ name, file, private: p, dependencies }))).toEqual([
      { name: 'tool', file: 'tools/pyproject.toml', private: undefined, dependencies: [] },
      { name: 'repo', file: 'requirements.txt', private: true, dependencies: ['pandas', 'pydantic', 'sqlalchemy', 'pytest'] },
    ]);
  });

  it('reads a Python project, PEP 621 or Poetry', () => {
    const pep = read(
      'pyproject.toml',
      '[project]\nname = "orders-etl"\nversion = "0.3.0"\ndependencies = ["requests>=2", "pandas[excel] ; python_version>\'3.10\'"]\n[project.scripts]\norders = "orders.cli:main"\n[dependency-groups]\ndev = ["pytest"]',
    ).facts.packages[0];
    expect(pep).toMatchObject({ ecosystem: 'python', name: 'orders-etl', version: '0.3.0', scripts: ['orders'] });
    expect(pep?.dependencies).toEqual(['requests', 'pandas', 'pytest']);

    const poetry = read('pyproject.toml', '[tool.poetry]\nname = "etl"\n[tool.poetry.dependencies]\npython = "^3.12"\npandas = "^2"\n[tool.poetry.group.dev.dependencies]\npytest = "^8"\n[tool.poetry.dev-dependencies]\nblack = "*"').facts
      .packages[0];
    expect(poetry).toMatchObject({ name: 'etl', dependencies: ['pandas', 'black', 'pytest'] });
  });

  it('reads OpenAPI endpoints from YAML and JSON', () => {
    const yaml = 'openapi: 3.1.0\ninfo:\n  title: Orders\n  version: "2"\npaths:\n  /orders:\n    get:\n      summary: List orders\n    post: {}\n';
    expect(read('api/openapi.yaml', yaml).facts.apis).toEqual([
      {
        title: 'Orders',
        file: 'api/openapi.yaml',
        version: '2',
        endpoints: [
          { method: 'GET', path: '/orders', summary: 'List orders' },
          { method: 'POST', path: '/orders' },
        ],
      },
    ]);
    const json = JSON.stringify({ swagger: '2.0', info: { title: 'Old' }, paths: { '/a': { delete: {} } } });
    expect(read('swagger.json', json).facts.apis[0]?.endpoints).toEqual([{ method: 'DELETE', path: '/a' }]);
  });

  it('reads compose services', () => {
    const yaml = 'x-base: &base\n  image: shop/base:1\nservices:\n  web:\n    image: shop/web:1\n    ports: ["8080:80", { target: 9000 }]\n    depends_on: [api]\n  api:\n    <<: *base\n    depends_on:\n      db:\n        condition: service_healthy\n';
    expect(read('docker-compose.yml', yaml).facts.services).toEqual([
      { name: 'web', file: 'docker-compose.yml', image: 'shop/web:1', ports: ['8080:80', '9000'], dependsOn: ['api'] },
      { name: 'api', file: 'docker-compose.yml', image: 'shop/base:1', ports: [], dependsOn: ['db'] },
    ]);
  });

  it('reads GitHub workflows', () => {
    const yaml = 'name: CI\non:\n  push:\n    branches: [main]\n  workflow_dispatch:\njobs:\n  test: {}\n  deploy: {}\n';
    expect(read('.github/workflows/ci.yml', yaml).facts.workflows).toEqual([
      { name: 'CI', file: '.github/workflows/ci.yml', triggers: ['push', 'workflow_dispatch'], jobs: ['test', 'deploy'] },
    ]);
    expect(read('.github/workflows/x.yml', 'on: push\njobs: {}').facts.workflows[0]?.triggers).toEqual(['push']);
  });

  it('reads declared data flows from overdocs.yml at the repo root', () => {
    const yaml = 'reads:\n  - from: payments\n    data: payment status\n    how: webhook\n  - billing\nwrites:\n  - to: Orders DB\n  - {}\n';
    expect(read('overdocs.yml', yaml).facts.flows).toEqual([
      { direction: 'reads', other: 'payments', data: 'payment status', how: 'webhook', file: 'overdocs.yml' },
      { direction: 'reads', other: 'billing', data: undefined, how: undefined, file: 'overdocs.yml' },
      { direction: 'writes', other: 'Orders DB', data: undefined, how: undefined, file: 'overdocs.yml' },
    ]);
    expect(read('sub/overdocs.yml', yaml).facts.flows).toEqual([]);
  });

  it('turns a broken file into a warning and skips files that are not what their name says', () => {
    const { facts, warnings } = readFacts('repo', [
      { path: 'package.json', content: '{ broken' },
      { path: 'docs/openapi-notes.yaml', content: 'title: not a spec' },
    ]);
    expect(facts.packages).toEqual([]);
    expect(facts.apis).toEqual([]);
    expect(warnings).toEqual([{ source: 'repo', file: 'package.json', message: expect.stringContaining('Could not read') }]);
  });
});
