/* global document, localStorage, navigator */
// Slower opt-in checks. Use actual Chrome storage policy and wall time.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const saveKey = 'medievalIdleAdventureSaveData_v2';

export function checkManualSave(before, saved, message) {
    assert.ok(message?.endsWith('Game Manually Saved.'), 'Manual save failed');
    assert.ok(saved?.lastSaveTime >= before, 'Stored save is stale');
}

async function save(page) {
    const before = await page.evaluate(() => Date.now());
    await page.click('#save-button');
    const { saved, message } = await page.evaluate(key => ({
        saved: JSON.parse(localStorage.getItem(key)),
        message: document.querySelector('#log-messages')?.firstElementChild?.textContent,
    }), saveKey);
    checkManualSave(before, saved, message);
    return saved;
}

// One thief remains in camp throughout. Use the time recorded by each save,
// so runner delays cannot cause a missed or duplicated reward to pass.
export function checkEarnings(start, end, loot) {
    assert.ok(end.lastSaveTime > start.lastSaveTime);
    const expected = start.gold + (end.lastSaveTime - start.lastSaveTime) / 2000 + loot;
    assert.ok(Math.abs(end.gold - expected) < 0.001, 'Unexpected camp income or adventure reward');
    assert.equal(end.assignments.camp_tasks.thief, 1);
    assert.equal(end.units.thief.count, start.units.thief.count);
    assert.deepEqual(end.activeAdventures, []);
}

async function runProfile(directory, url, scenario) {
    // Playwright keeps background Chrome tabs visible through focus emulation.
    // Use Chrome's real tab focus for this check, with the sandbox left on.
    const { launch } = await import('puppeteer-core');
    const browser = await launch({
        channel: 'chrome',
        userDataDir: directory,
        pipe: true,
        headless: false,
        ignoreDefaultArgs: [
            '--disable-background-timer-throttling',
            '--disable-backgrounding-occluded-windows',
            '--disable-renderer-backgrounding',
        ],
    });
    try {
        const page = (await browser.pages())[0] ?? await browser.newPage();
        await page.emulateFocusedPage(false);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const origin = new URL(url).origin;
        await page.setRequestInterception(true);
        page.on('request', request =>
            new URL(request.url()).origin === origin ? request.continue() : request.abort());
        await page.goto(url);
        await page.waitForSelector('#recruit-thief-button');
        const result = await scenario(page);
        assert.deepEqual(errors, []);
        return result;
    } finally {
        await browser.close();
    }
}

// Edit only the disposable profile, with Chrome shut down between launches.
// If Chrome changes how it stores this preference, the denial check must fail.
async function blockStorage(directory, blocked) {
    const file = join(directory, 'Default', 'Preferences');
    const prefs = JSON.parse(await readFile(file, 'utf8'));
    prefs.profile ??= {};
    prefs.profile.default_content_setting_values ??= {};
    prefs.profile.default_content_setting_values.cookies = blocked ? 2 : 1;
    await writeFile(file, JSON.stringify(prefs));
}

async function temporaryPlay(page) {
    const denied = await page.evaluate(key => {
        try {
            localStorage.getItem(key);
            return false;
        } catch (error) {
            return error.name === 'SecurityError';
        }
    }, saveKey);
    assert.ok(denied, 'Chrome did not block site storage');
    assert.match(await page.$eval('#log-messages', el => el.textContent), /Saving is disabled/);
    await page.click('#recruit-thief-button');
    assert.equal(await page.$eval('#gold-count', el => el.textContent), '0');
    await page.click('#save-button');
    await delay(11_000); // Allow the normal periodic save as well.
    await page.goto('about:blank');
}

async function backgroundAdventure(page) {
    // Let the game earn the second thief. No mocked clocks or fixture writes.
    await page.waitForSelector('#recruit-thief-button:enabled', { timeout: 45_000 });
    await page.click('#recruit-thief-button');
    await page.locator('#adventure-minor_loot_run-thief-input').fill('1');
    await page.click('button[data-adventure-type-id="minor_loot_run"]');
    const start = await save(page);
    assert.equal(start.activeAdventures.length, 1);
    assert.equal(start.activeAdventures[0].reward, 85);
    assert.equal(start.units.thief.count, 2);
    assert.equal(await page.evaluate(() => document.hidden), false);
    const foreground = await page.browserContext().newPage();
    await foreground.bringToFront();
    await page.waitForFunction(() => document.hidden, { polling: 100, timeout: 5000 });
    await delay(62_000);
    assert.equal(await page.evaluate(() => document.hidden), true);
    await page.bringToFront();
    await page.waitForFunction(() => !document.hidden);
    await page.waitForFunction(() => !document.querySelector('.active-adventure-display'));
    const returned = await save(page);
    checkEarnings(start, returned, 85);
    await page.reload();
    const reloaded = await save(page);
    checkEarnings(returned, reloaded, 0);
    checkEarnings(start, reloaded, 85);
    console.log('PASS real background tab, camp income, one loot reward and reload');
}

export async function checkStability(url) {
    const directory = await mkdtemp(join(tmpdir(), 'medieval-chrome-'));
    try {
        const initial = await runProfile(directory, url, async page => {
            console.log('Stability browser', await page.evaluate(() => navigator.userAgent));
            await page.click('#recruit-thief-button');
            await page.click('#assign-camp_tasks-thief-button');
            const saved = await save(page);
            assert.equal(saved.units.thief.count, 1);
            assert.equal(saved.assignments.camp_tasks.thief, 1);
            return saved;
        });
        await blockStorage(directory, true);
        await runProfile(directory, url, temporaryPlay);
        await blockStorage(directory, false);
        await runProfile(directory, url, async page => {
            assert.equal(await page.$eval('#gps-count', el => el.textContent), '0.5');
            checkEarnings(initial, await save(page), 0);
            console.log('PASS blocked site storage, temporary play and intact original save');
            await backgroundAdventure(page);
        });
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
}
