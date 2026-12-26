#!/usr/bin/env node
/**
 * Headless smoke test for the built app.
 *
 * Usage: pnpm build && pnpm preview --port 4173 & ; node scripts/smoke.mjs
 * Env: SMOKE_URL (default http://localhost:4173/), SMOKE_OUT (screenshots dir),
 *      SMOKE_DOWNLOADS (download dir, default /tmp/opencode/smoke-downloads).
 */
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const BASE = process.env.SMOKE_URL || 'http://localhost:4173/';
const OUT = process.env.SMOKE_OUT || '/tmp/opencode/shots';
const DL = process.env.SMOKE_DOWNLOADS || '/tmp/opencode/smoke-downloads';
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome-stable';
mkdirSync(OUT, { recursive: true });
mkdirSync(DL, { recursive: true });

let failures = 0;
function check(cond, label, extra = '') {
  if (!cond) failures += 1;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? `  [${extra}]` : ''}`);
}

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
});

const ctx = await browser.newContext({
  viewport: { width: 1440, height: 960 },
  acceptDownloads: true,
  locale: 'en-US', // the UI must still default to Indonesian
});
const page = await ctx.newPage();
const consoleErrors = [];
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text());
});
page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));
page.on('response', (res) => {
  if (res.status() >= 400 && !/\/tiles\/\d+\//.test(res.url())) {
    consoleErrors.push(`http ${res.status()}: ${res.url()}`);
  }
});

const shot = async (name, opts = {}) => {
  await page.screenshot({ path: resolve(OUT, name), ...opts });
};

// ---------- Import ----------
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForSelector('.hero__title');
check((await page.locator('html').getAttribute('lang')) === 'id', 'UI defaults to Indonesian even with en-US browser locale');
check((await page.locator('.tabs').innerText()).includes('Impor'), 'Indonesian tabs visible');
check(await page.locator('.dropzone').isVisible(), 'dropzone visible before import');
await shot('01-import.png', { fullPage: true });

await page.getByRole('button', { name: 'Coba save demo' }).click();
await page.waitForSelector('.page--dashboard');
check(await page.locator('.active-save').count() === 0, 'after demo load the app navigates to dashboard');
const scoreText = await page.locator('[data-testid="score-value"]').innerText();
check(/31[.,]25/.test(scoreText), 'community score shows 31.25%', scoreText);
const dashText = await page.locator('.page--dashboard').innerText();
check(dashText.includes('Mount Fay'), 'dashboard shows bench region Mount Fay');
check(dashText.includes('Nilai di save: 31.3%'), 'dashboard shows raw save completion value');
check(dashText.includes('13j 0m') || dashText.includes('13j'), 'playtime formatted in Indonesian');
await shot('02-dashboard.png', { fullPage: true });

// ---------- Map ----------
await page.locator('.tabs button', { hasText: 'Peta' }).click();
await page.waitForSelector('.page--map');
await page.waitForSelector('.leaflet-container');
await page.waitForTimeout(1600);
const pinCount = await page.locator('.ssl-pin').count();
const tileCount = await page.locator('.leaflet-tile-loaded').count();
check(pinCount > 50, 'map renders marker pins', `${pinCount} pins`);
check(tileCount > 0, 'map tiles loaded', `${tileCount} tiles`);
await shot('03-map.png');

await page.locator('.map-side input[type="search"]').fill('flea');
await page.waitForSelector('.search-results li');
const resultCount = await page.locator('.search-results li').count();
check(resultCount > 0, 'map search returns results', `${resultCount}`);
await page.locator('.search-results li button').first().click();
await page.waitForSelector('.map-detail');
check((await page.locator('.map-detail__title').innerText()).length > 0, 'clicking search result opens marker detail');
await shot('04-map-detail.png');

await page.locator('.page-head__badges button', { hasText: 'Reset filter' }).click();
await page.waitForTimeout(250);
const countAll = await page.locator('.page-head__badges .badge--gold').first().innerText();
await page.locator('.page--map .mini-seg button').filter({ hasText: /^Selesai$/ }).click();
await page.waitForTimeout(300);
const countDone = await page.locator('.page-head__badges .badge--gold').first().innerText();
check(countAll !== countDone, 'status filter changes marker count', `${countAll} -> ${countDone}`);

// region filter + polygon highlight
const regionSelect = page.locator('#map-region');
const regionValue = await regionSelect.locator('option').nth(1).getAttribute('value');
await regionSelect.selectOption(regionValue);
await page.waitForTimeout(700);
const overlayPaths = await page.locator('.leaflet-overlay-pane path').count();
check(overlayPaths > 0, 'region filter draws polygon highlight', `${overlayPaths} paths`);
await shot('05-map-region.png');

// ---------- Checklist ----------
await page.locator('.tabs button', { hasText: 'Checklist' }).click();
await page.waitForSelector('.list-cats');
const catCount = await page.locator('.list-cat').count();
check(catCount === 27, 'checklist shows 27 categories', `${catCount}`);
const scoredOpen = await page.locator('.list-cat--scored .list-cat__body').count();
check(scoredOpen === 6, 'six weighted categories are expanded by default', `${scoredOpen}`);
await shot('06-checklist.png', { fullPage: true });

const listSearch = page.locator('.list-toolbar input[type="search"]');
await listSearch.fill('flea');
await page.waitForTimeout(400);
const catCountFlea = await page.locator('.list-cat').count();
check(catCountFlea > 0 && catCountFlea < 10, 'checklist search narrows categories', `${catCountFlea}`);
await listSearch.fill('');
await page.waitForTimeout(350);
await page.locator('.list-toolbar .segmented__btn', { hasText: 'Belum selesai' }).click();
await page.waitForTimeout(350);
const visibleItems = await page.locator('.list-item:visible').count();
const missingItems = await page.locator('.list-item.is-missing:visible').count();
check(visibleItems > 0 && missingItems === visibleItems, 'pending filter hides completed items', `${missingItems}/${visibleItems}`);
await page.locator('.list-toolbar__bulk button', { hasText: 'Reset' }).click();
await page.waitForTimeout(300);

// ---------- Editor: bench ----------
await page.locator('.tabs button', { hasText: 'Editor' }).click();
await page.waitForSelector('.bench-picker');
await shot('07-editor-bench.png');
check((await page.locator('.bench-current__scene').innerText()).includes('Peak_12'), 'bench tab shows current respawn');
const benchTotal = await page.locator('.bench-item').count();
check(benchTotal === 174, 'bench list renders all 174 points', `${benchTotal}`);

const firstBench = page.locator('.bench-item').first();
const firstBenchCode = (await firstBench.locator('code').innerText()).trim();
await firstBench.click();
await page.waitForTimeout(300);
check((await page.locator('.bench-current__scene').innerText()).includes(firstBenchCode), 'applying a bench updates the respawn scene', firstBenchCode);
check((await page.locator('.diff-item').count()) > 0, 'bench change appears in diff panel');
check((await page.locator('.page-head__badges').innerText()).includes('Ada perubahan dari save asli'), 'dirty badge shown in editor header');
const benchFilter = page.locator('.bench-toolbar__kind select');
await benchFilter.selectOption('spawn');
await page.waitForTimeout(250);
const spawnCount = await page.locator('.bench-item').count();
check(spawnCount > 0 && spawnCount < benchTotal, 'bench kind filter works', `${spawnCount} spawns`);
await benchFilter.selectOption('all');

// ---------- Editor: quick ----------
await page.locator('.editor-tab', { hasText: 'Edit Cepat' }).click();
await page.waitForSelector('.quick-fields');
const geoField = page.locator('.field', { has: page.locator('.field__label', { hasText: 'Rosario (geo)' }) }).locator('input');
await geoField.fill('1234');
await page.waitForTimeout(200);
check((await geoField.inputValue()) === '1234', 'geo number field accepts input');
const toggle = page.locator('.flag-toggle[title="hasDoubleJump"]');
check((await toggle.getAttribute('aria-checked')) === 'false', 'hasDoubleJump flag starts off in demo save');
await toggle.click();
check((await toggle.getAttribute('aria-checked')) === 'true', 'flag toggle flips hasDoubleJump');
const diffText1 = await page.locator('.diff-list').innerText();
check(diffText1.includes('playerData.geo') && diffText1.includes('hasDoubleJump'), 'diff panel lists geo and flag change');
await shot('08-editor-quick.png');

// ---------- Editor: raw JSON ----------
await page.locator('.editor-tab', { hasText: 'JSON Mentah' }).click();
const area = page.locator('.raw-json__area');
await area.waitFor();
const jsonText = await area.inputValue();
const parsedNow = JSON.parse(jsonText);
check(parsedNow.playerData.geo === 1234, 'raw JSON reflects quick edit');
check(parsedNow.playerData.hasDoubleJump === true, 'raw JSON reflects flag toggle');
check(await page.locator('.raw-json__msg.is-good').count() === 1, 'raw JSON live validation passes');

const setArea = async (value) => {
  await area.evaluate((el, v) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
};
await setArea('{bad json');
await page.waitForTimeout(200);
check((await page.locator('.raw-json__msg.is-bad').innerText()).includes('JSON tidak valid'), 'invalid JSON shows parse error');
check(await page.locator('.raw-json__bar button', { hasText: 'Terapkan JSON' }).isDisabled(), 'apply disabled for invalid JSON');
await shot('09-editor-json-invalid.png');

await page.locator('.raw-json__bar button', { hasText: 'Muat ulang dari draft' }).click();
await page.waitForTimeout(200);
check(JSON.parse(await area.inputValue()).playerData.geo === 1234, 'reload restores JSON from draft');

const edited = JSON.parse(await area.inputValue());
edited.playerData.geo = 4321;
await setArea(JSON.stringify(edited, null, 2));
await page.waitForTimeout(200);
check((await page.locator('.raw-json__state').innerText()).includes('belum diterapkan'), 'pending JSON state shown');
await page.locator('.raw-json__bar button', { hasText: 'Terapkan JSON' }).click();
await page.waitForTimeout(300);
check((await page.locator('.raw-json__state').innerText()).includes('sama dengan draft'), 'applying JSON syncs draft');
check((await page.locator('.raw-json__msg.is-good').count()) === 1, 'applied JSON is valid');
await shot('10-editor-json.png');

// ---------- Backup download ----------
const [backupDownload] = await Promise.all([
  page.waitForEvent('download'),
  page.locator('.edit-apply button', { hasText: 'Unduh backup asli' }).click(),
]);
const backupPath = resolve(DL, backupDownload.suggestedFilename());
await backupDownload.saveAs(backupPath);
const originalBytes = readFileSync(resolve('public/demo/demo-save.dat'));
check(readFileSync(backupPath).equals(originalBytes), 'original backup download matches demo save bytes', backupDownload.suggestedFilename());

// ---------- Encrypt & download ----------
const encryptBtn = page.locator('.edit-apply button', { hasText: 'Enkripsi & unduh .dat' });
check(await encryptBtn.isDisabled(), 'encrypt is blocked until confirmation is ticked');
await page.locator('.check-row input').check();
check(!(await encryptBtn.isDisabled()), 'encrypt enabled after confirmation');
const [editedDownload] = await Promise.all([
  page.waitForEvent('download'),
  encryptBtn.click(),
]);
const editedPath = resolve(DL, editedDownload.suggestedFilename());
await editedDownload.saveAs(editedPath);
await page.waitForSelector('.edit-result');
const resultText = await page.locator('.edit-result').innerText();
check(resultText.includes('Berhasil!'), 'encrypt shows success message');
check(editedDownload.suggestedFilename().endsWith('.edited.dat'), 'download name suggests rename', editedDownload.suggestedFilename());
await shot('11-editor-success.png');

// ---------- Language switch ----------
await page.locator('.lang-switch button', { hasText: 'EN' }).click();
await page.waitForTimeout(200);
const tabsEn = await page.locator('.tabs').innerText();
check(tabsEn.includes('Import') && tabsEn.includes('Map') && tabsEn.includes('Editor'), 'English switch translates nav');
await page.locator('.tabs button', { hasText: 'Dashboard' }).click();
await page.waitForSelector('.page--dashboard');
const dashEn = await page.locator('.page--dashboard').innerText();
check(dashEn.toLowerCase().includes('completion score') && dashEn.includes('Progress Dashboard'), 'English dashboard rendered');
await shot('12-dashboard-en.png');
await page.locator('.lang-switch button', { hasText: 'ID' }).click();

// ---------- Persistence ----------
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('.active-save');
check((await page.locator('.active-save').innerText()).includes('Save aktif'), 'save persists across reload (localStorage)');
const storedDraft = await page.evaluate(() => {
  const raw = localStorage.getItem('ssl.save.v1');
  return raw ? JSON.parse(raw).dataJson : null;
});
check(storedDraft && JSON.parse(storedDraft).playerData.geo === 4321, 'edited draft persists across reload');

const clearBtn = page.locator('.active-save__danger button');
await clearBtn.click();
await clearBtn.click();
await page.waitForSelector('.dropzone');
check((await page.evaluate(() => localStorage.getItem('ssl.save.v1'))) === null, 'clear removes save from localStorage');

// ---------- Mobile layout ----------
const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true, isMobile: true, hasTouch: true });
const mp = await mobile.newPage();
mp.on('pageerror', (e) => consoleErrors.push(`mobile pageerror: ${e.message}`));
await mp.goto(BASE, { waitUntil: 'networkidle' });
await mp.screenshot({ path: resolve(OUT, '13-mobile-import.png'), fullPage: true });
await mp.getByRole('button', { name: 'Coba save demo' }).click();
await mp.waitForSelector('.page--dashboard');
await mp.screenshot({ path: resolve(OUT, '14-mobile-dashboard.png'), fullPage: true });
const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check(overflow <= 1, 'no horizontal overflow on mobile dashboard', `${overflow}px`);
await mp.locator('.tabs button', { hasText: 'Peta' }).click();
await mp.waitForSelector('.leaflet-container');
await mp.waitForTimeout(1400);
await mp.screenshot({ path: resolve(OUT, '15-mobile-map.png') });
const overflowMap = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check(overflowMap <= 1, 'no horizontal overflow on mobile map', `${overflowMap}px`);
await mp.locator('.tabs button', { hasText: 'Editor' }).click();
await mp.waitForSelector('.bench-picker');
await mp.screenshot({ path: resolve(OUT, '16-mobile-editor.png') });
const overflowEd = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check(overflowEd <= 1, 'no horizontal overflow on mobile editor', `${overflowEd}px`);
await mobile.close();

// ---------- Report ----------
const relevantErrors = consoleErrors.filter((e) => !/tiles\/\d+/.test(e));
check(relevantErrors.length === 0, 'no console/page/http errors', relevantErrors.slice(0, 5).join(' | '));
writeFileSync(resolve(DL, 'meta.json'), JSON.stringify({ backup: backupPath, edited: editedPath, benchCode: firstBenchCode, errors: consoleErrors }, null, 2));
await browser.close();
console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
