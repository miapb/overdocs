// Clicks through the sample site and checks links, anchors, images, Mermaid and the language switch.
// Usage: npm run dev, then: node scripts/smoke.mjs http://localhost:5173
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://localhost:5173';
const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

const check = async (name, fn) => {
  await fn();
  console.log(`ok  ${name}`);
};

try {
  await check('cross-page link with anchor scrolls to the heading', async () => {
    await page.goto(`${base}/shop-api`, { waitUntil: 'networkidle' });
    await page.click('text=Order states');
    await page.waitForURL('**/shop-api/docs/architecture#order-states');
    await page.waitForSelector('#order-states');
    await page.waitForSelector(".mermaid svg");
    await page.waitForTimeout(500);
    const top = await page.evaluate(() => document.getElementById('order-states').getBoundingClientRect().top);
    assert.ok(top < 200, `heading is at ${top}px`);
  });

  await check('image from the repo loads', async () => {
    const ok = await page.evaluate(() => [...document.querySelectorAll('.content img')].every((i) => i.naturalWidth > 0));
    assert.ok(ok);
  });

  await check('a repo with an icon in the config shows it in the sidebar', async () => {
    const icon = page.locator('.repo-row:has-text("Web shop") .avatar-icon img');
    await icon.waitFor();
    assert.ok(await icon.evaluate((i) => i.naturalWidth > 0));
  });

  await check('Mermaid blocks render as SVG', async () => {
    await page.waitForSelector('.mermaid svg');
    assert.equal(await page.locator('.mermaid').count(), 2);
  });

  await check('code file links point to the repo', async () => {
    await page.goto(`${base}/shop-api`, { waitUntil: 'networkidle' });
    const href = await page.getAttribute('text=src/server.ts', 'href');
    assert.equal(href, 'https://github.com/example/shop-api/blob/main/src/server.ts');
  });

  await check('broken links are marked', async () => {
    await page.goto(`${base}/shop-web/docs/faq`, { waitUntil: 'networkidle' });
    assert.equal(await page.textContent('.broken-link'), 'old page');
  });

  await check('language switch shows the variant and translates the sidebar', async () => {
    await page.goto(`${base}/shop-api/docs/architecture`, { waitUntil: 'networkidle' });
    await page.selectOption('.lang-switch select', 'nb');
    await page.waitForSelector('h1:text("Arkitektur")');
    assert.ok(await page.isVisible('.sidebar >> text=Arkitektur'));
    await page.click('.sidebar >> text=Guides');
    await page.waitForSelector('h1:text("Guides")');
    assert.equal(await page.locator('.lang-note').count(), 0);
  });

  await check('a language link on the same page switches language', async () => {
    await page.goto(`${base}/shop-web`, { waitUntil: 'networkidle' });
    await page.selectOption('.lang-switch select', 'en');
    await page.click('.content >> text=Norsk');
    await page.waitForSelector('h1:text("Nettbutikk")');
    assert.equal(await page.inputValue('.lang-switch select'), 'nb');
  });

  await check('search finds a page by its text and opens it', async () => {
    await page.goto(`${base}/`, { waitUntil: 'networkidle' });
    await page.keyboard.press('/');
    await page.keyboard.type('parcel warehouse');
    await page.waitForSelector('.search-results [role=option]');
    await page.keyboard.press('Enter');
    await page.waitForURL('**/shop-api/docs/architecture');
  });

  await check('pages link to their source for editing', async () => {
    const href = await page.getAttribute('.edit-link', 'href');
    // The reader is still on Norwegian from the step before, so the edit link names that file.
    assert.equal(href, 'https://github.com/example/shop-api/edit/main/docs/architecture.nb.md');
  });

  await check('the page summary shows under the title', async () => {
    await page.waitForSelector('h1 + .summary');
  });

  await check('Overview mode folds code blocks and is remembered', async () => {
    await page.goto(`${base}/shop-api/docs/guides/local-setup`, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('.code-fold').count(), 0);
    await page.click('[aria-label="Reading mode"] >> text=Overview');
    await page.waitForSelector('.code-fold pre', { state: 'attached' });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.code-fold pre', { state: 'attached' });
    await page.click('[aria-label="Reading mode"] >> text=Developer');
  });

  await check('Overview mode lists the glossary words a page uses and hides the file path', async () => {
    await page.goto(`${base}/shop-api/docs/architecture`, { waitUntil: 'networkidle' });
    const diagram = await page.waitForSelector('.mermaid svg');
    await page.click('[aria-label="Reading mode"] >> text=Overview');
    assert.ok(await diagram.evaluate((el) => el.isConnected), 'switching the mode keeps the drawn diagrams');
    await page.click('.page-terms summary');
    await page.waitForSelector('.page-terms dt a:text("Postgres")');
    assert.equal(await page.locator('.chip-mono').count(), 0);
    await page.click('[aria-label="Reading mode"] >> text=Developer');
    await page.waitForSelector('.chip-mono');
  });

  await check('the theme switch sets and clears the theme', async () => {
    await page.click('[aria-label="Theme"] [title=Dark]');
    assert.equal(await page.getAttribute('html', 'data-theme'), 'dark');
    await page.click('[aria-label="Theme"] >> text=Auto');
    assert.equal(await page.getAttribute('html', 'data-theme'), null);
  });

  await check('Copy as Markdown copies the page source', async () => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
    await page.goto(`${base}/shop-api/docs/guides/local-setup`, { waitUntil: 'networkidle' });
    await page.click('.page-aside >> text=Copy as Markdown');
    await page.waitForSelector('.page-aside button:text("Copied")');
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^# /m);
  });

  await check('llms.txt lists pages and links to their Markdown', async () => {
    const index = await (await page.request.get(`${base}/llms.txt`)).text();
    const link = /\]\((\/_content\/files\/[^)]+\.md)\)/.exec(index)?.[1];
    assert.ok(link, 'no Markdown link in llms.txt');
    assert.equal((await page.request.get(base + link)).status(), 200);
    assert.ok((await (await page.request.get(`${base}/llms-full.txt`)).text()).includes('Source: '));
  });

  await check('About this repo lists code facts and links to other repos', async () => {
    await page.goto(`${base}/shop-api/docs/architecture`, { waitUntil: 'networkidle' });
    await page.click('.nav-link:text("About this repo")');
    await page.waitForSelector('h2:text("APIs")');
    assert.ok(await page.isVisible('code:text("/orders")'));
    await page.click('summary:has-text("@example/shop-client")');
    assert.ok(await page.isVisible('dd:text("Places an order and returns its id.")'));
    await page.click('.repo-item:has-text("Web shop")');
    await page.waitForSelector('h1:text("About Web shop")');
    assert.ok(await page.isVisible('h3:text("Uses")'));
  });

  await check('a project page lists its repos and how they connect', async () => {
    await page.goto(`${base}/`, { waitUntil: 'networkidle' });
    await page.click('.repo-item[href$="/_projects/shop"]');
    await page.waitForSelector('h2:text("How the repos connect")');
    await page.waitForSelector('.content svg[id^="mermaid-"]');
    await page.waitForSelector('h2:text("Data flow")');
    assert.equal(await page.locator('.content td:has-text("inferred")').count(), 1);
    assert.equal(await page.locator('.content .repo-list li').count(), 2);
  });

  // The sample's history depends on the clone, so only the page itself is checked.
  await check('What changed opens from the sidebar and filters by project', async () => {
    await page.click('.hub-link:has-text("What changed")');
    await page.waitForSelector('h1:text("What changed")');
    await page.selectOption('.changes-filter select', 'shop');
    assert.ok(page.url().endsWith('/_changes?in=shop'));
  });

  await check('Glossary merges a term from two repos and finds it by a word in its definition', async () => {
    await page.click('.hub-link:has-text("Glossary")');
    await page.waitForSelector('#order');
    assert.equal(await page.locator('#order .term-definition').count(), 2);
    await page.fill('.glossary input', 'database');
    await page.waitForSelector('.term >> nth=1', { state: 'detached' });
    assert.equal(await page.locator('.term h2').innerText(), 'Postgres');
  });

  await check('Doc gaps lists an unnamed service and a link that leads nowhere', async () => {
    await page.click('.hub-link:has-text("Doc gaps")');
    await page.waitForSelector('.gap-repo');
    const text = await page.locator('.gaps').innerText();
    assert.ok(text.includes('service db'));
    assert.ok(text.includes('returns.md'));
  });

  await check("a page shows its owner from the repo's CODEOWNERS and when it last changed", async () => {
    await page.goto(`${base}/shop-api/docs/guides/releasing`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.chip:has-text("Owner: @example/docs-writers")');
    await page.waitForSelector('.chip:has-text("Updated")');
  });

  // Only up to asking: no model runs here.
  await check("Ask opens as a chat from the toolbar, answers from the page's project and asks for a model first", async () => {
    await page.goto(`${base}/shop-api/docs/architecture`, { waitUntil: 'networkidle' });
    await page.click('.ask-toggle');
    await page.waitForSelector('.ask-chat');
    assert.equal(await page.inputValue('.ask-scope select'), 'shop');
    await page.fill('#ask-field', 'How is an order paid?');
    await page.getByRole('button', { name: 'Set up', exact: true }).click();
    await page.waitForSelector('#ask-service:focus');
    await page.getByLabel('Model', { exact: true }).fill('test-model');
    assert.ok(await page.getByRole('button', { name: 'Send', exact: true }).isEnabled());
    assert.ok(await page.isVisible('#ask-model'), 'the model settings stay open while typing');
    assert.equal(await page.evaluate(() => localStorage.getItem('overdocs-ask-key')), null);
    await page.keyboard.press('Escape');
    await page.waitForSelector('.ask-chat', { state: 'hidden' });
  });

  await check('Settings holds the Ask model, shared with the chat, and the folded sidebar keeps its links', async () => {
    await page.click('.sidebar-tool:has-text("Settings")');
    await page.waitForSelector('h1:text("Settings")');
    assert.equal(await page.locator('.preferences').getByLabel('Model', { exact: true }).inputValue(), 'test-model');
    await page.click('[aria-label="Collapse sidebar"]');
    for (const name of ['What changed', 'Settings', 'Edit hub']) await page.waitForSelector(`.rail [aria-label="${name}"]`);
    await page.click('[aria-label="Expand sidebar"]');
  });

  // Only looks: saving would write a settings file next to the sample config.
  await check('Edit hub lists the repos and groups and turns on Save after a change', async () => {
    await page.click('.sidebar-tool:has-text("Edit hub")');
    await page.waitForSelector('h1:text("Edit hub")');
    assert.equal(await page.locator('.edit-row').count(), 3);
    const save = page.getByRole('button', { name: 'Save' });
    assert.ok(await save.isDisabled());
    await page.getByRole('button', { name: 'Move Web shop up' }).click();
    assert.ok(await save.isEnabled());
  });

  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
