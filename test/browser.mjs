import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { once } from 'node:events';

const root = await realpath('.');
let server;

async function medievalServer() {
    const files = new Map();
    for (const name of ['index.html', 'icon.svg', 'style.css', 'game.js', 'state.js', 'actions.js',
                        'calculations.js', 'jobs.js', 'saveLoad.js', 'ui.js']) {
        const file = join(root, name);
        assert.equal(await realpath(file), file, 'Unexpected symlink');
        files.set('/' + name, await readFile(file));
    }
    server = createServer((req, res) => {
        if (req.method !== 'GET' || !files.has(req.url)) return res.writeHead(404).end();
        const mime = req.url.endsWith('.js') ? 'text/javascript'
            : req.url.endsWith('.css') ? 'text/css'
            : req.url.endsWith('.svg') ? 'image/svg+xml' : 'text/html';
        res.writeHead(200, { 'Content-Type': mime + '; charset=utf-8' }).end(files.get(req.url));
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    return 'http://127.0.0.1:' + server.address().port + '/index.html';
}

async function check(page, url) {
    const start = Date.UTC(2026, 0, 1);
    const gold = async n => assert.equal(await page.textContent('#gold-count'), String(n));
    async function returnAfter(seconds) {
        await page.goto('about:blank');
        await page.goto(url + '#' + seconds);
    }
    // Hold the one-second game loop so the test controls delayed and queued ticks.
    await page.addInitScript(start => {
        const now = start + Number(location.hash.slice(1).split(':')[0]) * 1000;
        Date.now = () => now;
        const interval = window.setInterval.bind(window);
        window.setInterval = (callback, delay, ...args) => {
            if (delay !== 1000) return interval(callback, delay, ...args);
            window.reviewTick = callback;
            return 0;
        };
    }, start);
    await page.goto(url);
    assert.ok(await page.evaluate(async () => {
        const image = new Image();
        image.src = document.querySelector('link[rel="icon"]').href;
        await image.decode();
        return image.src === new URL('icon.svg', document.baseURI).href && image.naturalWidth > 0;
    }), 'The game favicon must load');
    await gold(10);
    await page.click('#recruit-thief-button');
    await page.click('#assign-camp_tasks-thief-button');
    await page.click('#save-button');
    await returnAfter(30);
    await gold(15);
    await page.click('#recruit-thief-button'); // second thief costs 12
    await page.fill('#adventure-minor_loot_run-thief-input', '1');
    await page.click('button[data-adventure-type-id="minor_loot_run"]');
    assert.equal(await page.locator('.active-adventure-display').count(), 1);
    await page.click('#save-button');
    await returnAfter(90);
    await gold(118); // 3 saved + 30 camp + 85 loot
    assert.equal(await page.locator('.active-adventure-display').count(), 0);
    await page.click('#save-button');
    await page.reload();
    await gold(118);

    // Fail only the next load. Leave writes and removal available so a stray
    // save or reset would change the real localStorage entry in this profile.
    const savedGame = () => page.evaluate(() =>
        localStorage.getItem('medievalIdleAdventureSaveData_v2'));
    const original = await savedGame();
    assert.equal(JSON.parse(original).gold, 118);
    await page.addInitScript(() => {
        if (location.hash !== '#90:deny-read') return;
        const read = Storage.prototype.getItem;
        Storage.prototype.getItem = function (key) {
            if (this !== localStorage || key !== 'medievalIdleAdventureSaveData_v2') {
                return read.call(this, key);
            }
            Storage.prototype.getItem = read;
            throw new DOMException('Temporary read denial', 'SecurityError');
        };
    });
    await returnAfter('90:deny-read');
    await gold(10);
    assert.match(await page.textContent('#log-messages'), /Saving is disabled/);
    await page.evaluate(() => {
        for (let i = 0; i < 10; i++) window.reviewTick();
    });
    assert.equal(await savedGame(), original);
    await page.click('#recruit-thief-button');
    await gold(0);
    await page.click('#save-button');
    assert.equal(await savedGame(), original);
    await returnAfter(90);
    await gold(118);
    assert.equal(await page.textContent('#gps-count'), '0.5');
    assert.equal(await savedGame(), original);

    // The second thief is back. Two thieves make one full gold per second.
    await page.click('#assign-camp_tasks-thief-button');
    await page.click('#save-button');
    await returnAfter(91);
    await gold(119);
    await page.evaluate(now => { Date.now = () => now; }, start + 151_000);
    await page.evaluate(() => window.reviewTick());
    await gold(179);
    await page.evaluate(() => window.reviewTick());
    await gold(179);

    // Simulate returning to an older game release after a save format upgrade.
    const newer = JSON.stringify({ ...JSON.parse(original), version: 4, newProgress: 99 });
    await page.addInitScript(save => {
        if (location.hash === '#151:newer') {
            localStorage.setItem('medievalIdleAdventureSaveData_v2', save);
        }
    }, newer);
    await returnAfter('151:newer');
    await gold(10);
    assert.match(await page.textContent('#log-messages'), /Saving is disabled/);
    await page.click('#save-button');
    assert.equal(await savedGame(), newer);
    await returnAfter(151);
    assert.equal(await savedGame(), newer);
    await gold(10);

    // Seed only after leaving the game so its unload save cannot replace the fixture.
    await page.goto('about:blank');
    await page.addInitScript(({ origin, start }) => {
        if (location.origin !== origin) return;
        localStorage.setItem('medievalIdleAdventureSaveData_v2', JSON.stringify({
            version: 2, gold: 42, lastSaveTime: start,
            units: { thief: { count: 2 } },
            assignments: { camp_tasks: { thief: 2 } }
        }));
    }, { origin: new URL(url).origin, start });
    await page.goto(url + '#151');
    await gold(42);
    assert.equal(await page.textContent('#gps-count'), '1.0');

    // At one gold per second the first soldier becomes affordable after eight ticks.
    const soldier = page.locator('#recruit-soldier-button');
    const thief = page.locator('#recruit-thief-button');
    const mage = page.locator('#recruit-mage-button');
    const buySoldiers = page.locator('#buy-all-soldier-button');
    await thief.focus();
    for (let seconds = 1; seconds <= 8; seconds++) {
        await page.evaluate(now => {
            Date.now = () => now;
            window.reviewTick();
        }, start + (151 + seconds) * 1000);
        await gold(42 + seconds);
        assert.equal(await soldier.isEnabled(), seconds === 8);
        assert.equal(await buySoldiers.isEnabled(), seconds === 8);
        assert.equal(await thief.isEnabled(), true);
        assert.equal(await mage.isDisabled(), true);
        assert.equal(await thief.evaluate(el => el === document.activeElement), true);
    }
    await soldier.click();
    await gold(0);
    assert.equal(await soldier.isDisabled(), true);
    assert.equal(await buySoldiers.isDisabled(), true);
    assert.equal(await thief.isDisabled(), true);
    assert.equal(await page.locator('.unit').filter({ has: soldier })
        .locator('.unit-count').textContent(), '1');

    // Save settles 58 seconds of camp income before the next regular tick.
    await page.evaluate(now => { Date.now = () => now; }, start + 217_000);
    await page.click('#save-button');
    await gold(58);
    assert.equal(await soldier.isEnabled(), true);

    await page.click('#unassign-camp_tasks-thief-button');
    await page.click('#unassign-camp_tasks-thief-button');
    const loot = page.locator('#adventure-minor_loot_run-thief-input');
    const caravan = page.locator('#adventure-guard_caravan-thief-input');
    const startLoot = page.locator('button[data-adventure-type-id="minor_loot_run"]');
    await loot.fill('1');
    await caravan.fill('1');
    await startLoot.click();
    assert.equal(await loot.inputValue(), '0');
    assert.equal(await caravan.inputValue(), '1');
    await startLoot.click();
    assert.equal(await page.locator('.active-adventure-display').count(), 1);
    await loot.fill('1');
    await startLoot.click();
    assert.equal(await page.locator('.active-adventure-display').count(), 2);

    // Two thieves are already away. Spend only the next three rounded prices.
    const buy = page.locator('#buy-all-thief-button');
    const camp = page.locator('#assign-all-camp-button');
    const release = page.locator('#unassign-all-camp-button');
    const send = page.locator('#send-all-guard_caravan-button');
    assert.match(await buy.textContent(), /Buy all \(3\)\s+48 gold/);
    await buy.click();
    await gold(10);
    assert.equal(await buy.isDisabled(), true);
    assert.equal(await release.isDisabled(), true);
    await camp.click();
    assert.equal(await page.textContent('#gps-count'), '4.5');
    assert.equal(await camp.isDisabled(), true);
    assert.equal(await send.isDisabled(), true);
    await release.click();
    assert.equal(await page.textContent('#gps-count'), '0.0');
    await page.click('#assign-camp_tasks-thief-button');
    const max = page.locator('#max-guard_caravan-thief');
    const preview = page.locator('#selected-guard_caravan');
    await max.click();
    assert.equal(await caravan.inputValue(), '2');
    assert.equal(await preview.textContent(), 'Selected · 170 gold');
    assert.equal(await max.textContent(), 'Clear');
    await max.click();
    assert.equal(await preview.textContent(), 'Selected · 0 gold');
    await caravan.fill('1');
    assert.equal(await preview.textContent(), 'Selected · 160 gold');
    assert.equal(await send.textContent(), 'Send all idle (3)');
    await send.click();
    assert.equal(await send.isDisabled(), true);
    assert.equal(await caravan.inputValue(), '0');
    await page.click('#save-button');
    const bulk = JSON.parse(await savedGame());
    assert.deepEqual(bulk.activeAdventures.map(a => a.units),
        [{ thief: 1 }, { thief: 1 }, { thief: 2, soldier: 1 }]);
    assert.equal(bulk.assignments.camp_tasks.thief, 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.evaluate(now => {
        Date.now = () => now;
        window.reviewTick();
    }, start + 277_000);
    await gold(210); // Original 10, 30 from camp, two 85-gold returns.
    assert.equal(await send.textContent(), 'Send all idle (2)');
    assert.equal(await send.isEnabled(), true);
    await checkExpansion(page, start, savedGame);
}

async function checkExpansion(page, start, savedGame) {
    const advance = seconds => page.evaluate(now => {
        Date.now = () => now;
        window.reviewTick();
    }, start + seconds * 1000);
    // The caravan returns for 260 and the remaining camp worker earns 21,000.
    await advance(42_277);
    await page.click('#save-button');
    assert.equal(JSON.parse(await savedGame()).gold, 21_470);
    assert.equal(await page.isDisabled('#staff-watchtower'), true);
    await page.click('#recruit-soldier-button');
    await page.click('#recruit-soldier-button');
    await page.click('#recruit-mage-button');
    await page.press('#staff-market_stall', 'Enter');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'release-market_stall');
    await page.click('#staff-watchtower');
    await page.click('#assign-all-camp-button');
    assert.equal(await page.textContent('#gps-count'), '40.0');

    await page.click('#more-recruits summary');
    for (const id of ['ranger', 'healer', 'knight']) {
        await page.click('#recruit-' + id + '-button');
        assert.equal(await page.isVisible('#recruit-' + id + '-button'), true);
    }
    assert.equal(await page.textContent('#gold-count'), '95');
    await page.click('#more-adventures summary');
    for (const [route, id] of [['greenwood_trail', 'ranger'], ['deliver_remedies', 'healer']]) {
        await page.click('#max-' + route + '-' + id);
        await page.click('button[data-adventure-type-id="' + route + '"]');
    }
    await page.click('#send-all-royal_escort-button');
    assert.equal(await page.isDisabled('#send-all-royal_escort-button'), true);
    assert.equal(await page.locator('.active-adventure-display').count(), 3);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.focus('#more-adventures-summary');
    await advance(42_577);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'more-adventures-summary');
    assert.equal(await page.locator('.active-adventure-display').count(), 2);
    await page.focus('#max-royal_escort-ranger');
    await advance(45_877);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'max-royal_escort-ranger');
    await advance(45_877);
    await page.click('#save-button');
    const saved = JSON.parse(await savedGame());
    assert.equal(saved.gold, 95 + 40 * 3600 + 24_750 + 297_000 + 4_860_000);
    assert.deepEqual(saved.activeAdventures, []);
    await page.press('#release-market_stall', 'Enter');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'staff-market_stall');
    await page.click('#release-watchtower');
    assert.equal(await page.textContent('#gps-count'), '2.0');
}

let browser;
try {
    const url = await medievalServer();
    if (process.argv.includes('--stability')) {
        const { checkStability } = await import('./stability.mjs');
        await checkStability(url);
    }
    browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true });
    console.log('Chrome', browser.version());
    for (const [width, height] of [[390, 844], [1280, 900]]) {
        const page = await browser.newPage({ viewport: { width, height } });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.setDefaultTimeout(8000);
        await page.route('**/*', route =>
            new URL(route.request().url()).origin === new URL(url).origin
                ? route.continue() : route.abort());
        await check(page, url);
        assert.deepEqual(errors, []);
        await page.close();
        console.log('PASS', width, height);
    }
} finally {
    await browser?.close();
    server?.close();
}
