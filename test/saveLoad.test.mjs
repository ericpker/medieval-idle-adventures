/* global window, document, localStorage */
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import * as state from '../state.js';
import * as calculations from '../calculations.js';

// Render into throwaway elements and capture the real game loop without a browser.
let init;
const element = () => ({
    dataset: {}, classList: { add() {} }, children: [],
    insertBefore() {}, appendChild() {}, addEventListener() {}, querySelector: element, querySelectorAll: () => [],
});
const balance = element();
const messages = element();
const displays = { 'gold-count': balance, 'log-messages': messages };
globalThis.document = {
    addEventListener: (_, callback) => { init = callback; },
    getElementById: id => displays[id] ?? element(), createElement: element, querySelector: element,
    querySelectorAll: () => [],
};
const { loadGame, saveGame, resetGame, triggerDebouncedSave } = await import('../saveLoad.js');
const actions = await import('../actions.js');
const now = 1_000_000;

beforeEach(t => {
    t.mock.method(Date, 'now', () => now);
    const storage = new Map();
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
            getItem: key => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, value),
            removeItem: key => storage.delete(key),
        },
    });
});

function seed(version, elapsed) {
    localStorage.setItem(state.SAVE_KEY, JSON.stringify({
        version, gold: 20, lastSaveTime: now - elapsed,
        units: { thief: { count: 3 } },
        assignments: { camp_tasks: { thief: 1 } },
        activeAdventures: [0, 30_000].map(offset => ({
            type: 'minor_loot_run', units: { thief: 1 }, reward: 85,
            departureTime: now - 60_000 + offset, duration: 60_000,
        })),
    }));
}

test('a new game starts with ten gold and no units or adventures', () => {
    assert.equal(loadGame(), false);
    assert.equal(state.gold, 10);
    assert.equal(state.units.thief.count, 0);
    assert.deepEqual(state.activeAdventures, []);
});

test('legacy saves restore units and gold without offline rewards', () => {
    seed(2, 10_000);
    assert.equal(loadGame(), true);
    assert.equal(state.gold, 20);
    assert.equal(state.units.thief.count, 3);
    assert.equal(state.activeAdventures.length, 2);
});

test('older builds can still read a new save before the player uses extra content', t => {
    t.mock.method(globalThis, 'setTimeout', () => null);
    seed(3, 0);
    assert.equal(loadGame(), true);
    saveGame();
    const original = JSON.parse(localStorage.getItem(state.SAVE_KEY));
    assert.deepEqual(Object.keys(original.units), ['thief', 'soldier', 'mage']);
    assert.deepEqual(original.assignments.camp_tasks, { thief: 1, soldier: 0, mage: 0 });
    state.setGold(1000);
    actions.recruitUnit('ranger');
    actions.assignUnitToJob('ranger', 'camp_tasks');
    saveGame();
    assert.equal(loadGame(), true);
    assert.equal(state.units.ranger.count, 1);
    assert.equal(state.assignments.camp_tasks.ranger, 1);
});

test('unversioned saves retain fractional gold and higher saved recruitment costs', () => {
    localStorage.setItem(state.SAVE_KEY, JSON.stringify({
        gold: 12.5, units: { thief: { count: 1, cost: 17 } },
    }));
    assert.equal(loadGame(), true);
    assert.equal(state.gold, 12.5);
    assert.equal(state.units.thief.cost, 17);
    saveGame();
    assert.equal(JSON.parse(localStorage.getItem(state.SAVE_KEY)).version, 3);
});

for (const [id, prices] of [
    ['thief', [10, 12, 14, 16, 18]],
    ['soldier', [50, 58, 67, 77, 88]],
    ['mage', [250, 288, 331, 381, 438]],
]) {
    test(`buy all for ${id} matches four individual purchases at the exact price`, t => {
        const saves = t.mock.method(globalThis, 'setTimeout', () => null);
        const log = t.mock.method(messages, 'insertBefore');
        loadGame();
        const total = prices.slice(0, 4).reduce((a, b) => a + b);
        state.setGold(total - 0.25);
        assert.equal(calculations.recruitmentQuote(id).count, 3);
        state.setGold(total);
        const { count, cost } = calculations.recruitmentQuote(id);
        assert.equal(count, 4);
        assert.equal(cost, total);
        assert.equal(state.gold, total);
        assert.deepEqual(state.units[id], { count: 0, cost: prices[0] });

        actions.recruitAll(id);
        assert.equal(state.gold, 0);
        assert.deepEqual(state.units[id], { count: 4, cost: prices[4] });
        assert.equal(log.mock.callCount(), 1);
        actions.recruitAll(id);
        assert.equal(saves.mock.callCount(), 1);
        assert.equal(calculations.recruitmentQuote(id).count, 0);
        const afterBulk = structuredClone(state.units);

        loadGame();
        state.setGold(total);
        for (const price of prices.slice(0, 4)) {
            assert.equal(state.units[id].cost, price);
            actions.recruitUnit(id);
        }
        assert.equal(state.gold, 0);
        assert.deepEqual(state.units, afterBulk);
    });
}

test('buy all starts at the saved price and preserves fractional gold across reload', t => {
    t.mock.method(globalThis, 'setTimeout', () => null);
    localStorage.setItem(state.SAVE_KEY, JSON.stringify({
        gold: 47.25, units: { thief: { count: 1, cost: 17 } },
    }));
    assert.equal(loadGame(), true);
    assert.equal(calculations.recruitmentQuote('thief', 1).cost, 17);
    assert.equal(calculations.recruitmentQuote('thief').cost, 17 + 14 + 16);
    actions.recruitAll('thief');
    saveGame();
    assert.equal(loadGame(), true);
    assert.equal(state.gold, 0.25);
    assert.deepEqual(state.units.thief, { count: 4, cost: 18 });
});

test('recruitment stops before the next price would invalidate the save', t => {
    const saves = t.mock.method(globalThis, 'setTimeout', () => null);
    localStorage.setItem(state.SAVE_KEY, JSON.stringify({
        gold: Number.MAX_VALUE, units: { thief: { count: 5062 } },
    }));
    assert.equal(loadGame(), true);
    actions.recruitUnit('thief');
    assert.equal(state.units.thief.count, 5062);
    assert.equal(calculations.recruitmentQuote('thief').count, 0);
    actions.recruitAll('thief');
    assert.equal(saves.mock.callCount(), 0);
    saveGame();
    assert.equal(loadGame(), true);
    assert.equal(state.gold, Number.MAX_VALUE);
});

for (const [problem, change] of [
    ['a newer version', save => { save.version = 4; save.newProgress = 99; }],
    ['a string balance', save => { save.gold = '20'; }],
    ['an invalid timestamp', save => { save.lastSaveTime = null; }],
    ['a fractional unit count', save => { save.units.thief.count = 3.5; }],
    ['a negative assignment', save => { save.assignments.camp_tasks.thief = -1; }],
    ['an unknown job', save => { save.assignments.quarry = {}; }],
    ['an incomplete crew', save => {
        save.units.soldier = { count: 2 };
        save.assignments.watchtower = { soldier: 2 };
    }],
    ['an extra crew member', save => {
        save.units.soldier = { count: 3 };
        save.units.mage = { count: 1 };
        save.assignments.watchtower = { soldier: 3, mage: 1 };
    }],
    ['a crew sharing a returning adventurer', save => {
        save.units.soldier = { count: 1 };
        save.assignments.market_stall = { thief: 1, soldier: 1 };
    }],
    ['a missing payout', save => { delete save.activeAdventures[0].reward; }],
    ['an invalid pending adventure', save => { save.activeAdventures[1].units = {}; }],
    ['a double-booked returning thief', save => { save.units.thief.count = 2; }],
]) {
    test(`protect saves with ${problem} before paying offline rewards`, t => {
        t.mock.method(console, 'error', () => {});
        seed(3, 10_000);
        const data = JSON.parse(localStorage.getItem(state.SAVE_KEY));
        change(data);
        const original = JSON.stringify(data);
        localStorage.setItem(state.SAVE_KEY, original);
        assert.equal(loadGame(), false);
        assert.equal(state.gold, 10);
        assert.equal(state.units.thief.count, 0);
        assert.deepEqual(state.activeAdventures, []);
        saveGame(true);
        saveGame();
        assert.equal(localStorage.getItem(state.SAVE_KEY), original);
    });
}

for (const elapsed of [10_000, 1_000, 500]) {
    test(`after ${elapsed} ms pay camp income and only the completed adventure once`, () => {
        seed(3, elapsed);
        const expected = 20 + 0.5 * elapsed / 1000 + 85;
        assert.equal(loadGame(), true);
        assert.equal(state.gold, expected);
        assert.deepEqual(state.activeAdventures.map(a => a.departureTime), [now - 30_000]);
        saveGame();
        assert.equal(loadGame(), true);
        assert.equal(state.gold, expected);
    });
}

test('both crews earn alongside camp and a returning adventure across a v3 reload', () => {
    seed(3, 10_000);
    const data = JSON.parse(localStorage.getItem(state.SAVE_KEY));
    data.units = { thief: { count: 4 }, soldier: { count: 3 }, mage: { count: 1 } };
    data.assignments.market_stall = { thief: 1, soldier: 1 };
    data.assignments.watchtower = { soldier: 2, mage: 1 };
    localStorage.setItem(state.SAVE_KEY, JSON.stringify(data));
    assert.equal(loadGame(), true);
    assert.equal(calculations.calculateCurrentGPS(), 38.5);
    assert.equal(state.gold, 20 + 10 * 38.5 + 85);
    assert.equal(state.activeAdventures.length, 1);
    assert.equal(calculations.getIdleUnits().thief, 1);
    saveGame();
    assert.equal(JSON.parse(localStorage.getItem(state.SAVE_KEY)).version, 3);
    assert.equal(loadGame(), true);
    assert.deepEqual(state.assignments.market_stall, data.assignments.market_stall);
    assert.deepEqual(state.assignments.watchtower, data.assignments.watchtower);
    assert.equal(state.gold, 20 + 10 * 38.5 + 85);
});

test('delayed and queued ticks settle camp and completed adventures exactly once', async t => {
    let tick;
    globalThis.window = { addEventListener() {} };
    t.mock.method(globalThis, 'setInterval', callback => { tick = callback; });
    t.mock.method(globalThis, 'setTimeout', () => null);
    await import('../game.js');
    seed(3, 1000);
    init();
    const initialGold = state.gold;

    Date.now.mock.mockImplementation(() => now + 60_000);
    tick();
    assert.equal(state.activeAdventures.length, 0);
    assert.equal(state.gold, initialGold + 30 + 85);
    tick();
    assert.equal(state.gold, initialGold + 30 + 85);

    Date.now.mock.mockImplementation(() => now + 62_000);
    saveGame();
    loadGame();
    tick();
    assert.equal(state.gold, initialGold + 31 + 85);
});

test('assignment changes pay only for time spent at camp', async t => {
    t.mock.method(globalThis, 'setTimeout', () => null);
    const { assignUnitToJob, unassignUnitFromJob } = await import('../actions.js');
    loadGame();
    state.units.thief.count = 1;
    Date.now.mock.mockImplementation(() => now + 5000);
    assignUnitToJob('thief', 'camp_tasks');
    Date.now.mock.mockImplementation(() => now + 9000);
    unassignUnitFromJob('thief', 'camp_tasks');
    assert.equal(state.gold, 12);
});

const noSpecialists = { ranger: 0, healer: 0, knight: 0 };

function loadMixedRoster() {
    localStorage.setItem(state.SAVE_KEY, JSON.stringify({
        version: 3, gold: 10, lastSaveTime: now,
        units: { thief: { count: 4 }, soldier: { count: 3 }, mage: { count: 2 } },
        assignments: { camp_tasks: { thief: 1, soldier: 1 } },
        activeAdventures: [{
            type: 'minor_loot_run', units: { thief: 1, mage: 1 }, reward: 100,
            departureTime: now, duration: 60_000,
        }],
    }));
    assert.equal(loadGame(), true);
}

test('staffing and releasing a crew settle only the previous rate and ignore stale actions', t => {
    loadMixedRoster();
    const saves = t.mock.method(globalThis, 'setTimeout', () => null);
    const log = t.mock.method(messages, 'insertBefore');
    const original = structuredClone(state.assignments);
    const idle = calculations.getIdleUnits();
    assert.equal(calculations.canStaffJob('market_stall', idle), true);
    assert.equal(calculations.canStaffJob('watchtower', idle), true);
    Date.now.mock.mockImplementation(() => now + 2000);
    assert.equal(actions.staffJob('market_stall'), true);
    assert.equal(state.gold, 10 + 2 * 3.5);
    assert.deepEqual(state.assignments.market_stall, { thief: 1, soldier: 1 });
    assert.equal(calculations.calculateCurrentGPS(), 9.5);
    assert.equal(calculations.canStaffJob('market_stall'), false);
    assert.equal(actions.staffJob('market_stall'), false);
    assert.equal(actions.staffJob('watchtower'), false); // A third soldier is busy at camp.
    for (const id of ['camp_tasks', 'unknown', '__proto__', 'constructor']) {
        assert.equal(actions.staffJob(id), false);
        assert.equal(actions.releaseJob(id), false);
    }
    assert.equal(saves.mock.callCount(), 1);
    assert.equal(log.mock.callCount(), 1);

    Date.now.mock.mockImplementation(() => now + 5500);
    assert.equal(actions.releaseJob('market_stall'), true);
    assert.equal(actions.releaseJob('market_stall'), false);
    assert.equal(saves.mock.callCount(), 2);
    assert.equal(log.mock.callCount(), 2);
    assert.equal(state.gold, 10 + 2 * 3.5 + 3.5 * 9.5);
    assert.deepEqual(state.assignments, original);
    assert.deepEqual(calculations.getIdleUnits(), idle);
    saveGame();
    assert.deepEqual(Object.keys(JSON.parse(localStorage.getItem(state.SAVE_KEY)).assignments), ['camp_tasks']);
});

test('the watchtower excludes adventurers and keeps its crew through bulk camp changes', t => {
    loadMixedRoster();
    t.mock.method(globalThis, 'setTimeout', () => null);
    assert.equal(actions.staffJob('watchtower'), true);
    assert.equal(actions.startAdventure('minor_loot_run', { mage: 1 }), false);
    actions.assignAllToCamp();
    assert.equal(calculations.calculateCurrentGPS(), 36.5);
    actions.unassignAllFromCamp();
    saveGame();
    assert.equal(loadGame(), true);
    assert.deepEqual(state.assignments.watchtower, { soldier: 2, mage: 1 });
    assert.equal(calculations.calculateCurrentGPS(), 32);
    assert.equal(actions.releaseJob('watchtower'), true);
    assert.equal(calculations.calculateCurrentGPS(), 0);
    assert.equal(calculations.getIdleUnits().mage, 1);
    assert.equal(actions.startAdventure('minor_loot_run', { mage: 1 }), true);
    assert.equal(actions.staffJob('watchtower'), false);
    assert.equal(calculations.getIdleUnits().soldier, 3);
});

test('single camp controls cannot change one member of a staffed crew', t => {
    loadMixedRoster();
    const saves = t.mock.method(globalThis, 'setTimeout', () => null);
    state.assignments.market_stall = { thief: 1, soldier: 1 };
    actions.assignUnitToJob('thief', 'market_stall');
    actions.unassignUnitFromJob('soldier', 'market_stall');
    assert.deepEqual(state.assignments.market_stall, { thief: 1, soldier: 1 });
    assert.equal(saves.mock.callCount(), 0);
});

test('bulk camp changes settle each previous rate once and leave away units alone', t => {
    loadMixedRoster();
    const saves = t.mock.method(globalThis, 'setTimeout', () => null);
    const log = t.mock.method(messages, 'insertBefore');
    const away = structuredClone(state.activeAdventures);
    assert.deepEqual(calculations.getIdleUnits(), { thief: 2, soldier: 2, mage: 1, ...noSpecialists });
    Date.now.mock.mockImplementation(() => now + 2000);
    actions.assignAllToCamp();
    assert.equal(state.gold, 10 + 2 * 3.5);
    assert.deepEqual(state.assignments.camp_tasks, { thief: 3, soldier: 3, mage: 1, ...noSpecialists });
    assert.equal(calculations.calculateCurrentGPS(), 25.5);
    actions.assignAllToCamp();
    assert.equal(log.mock.callCount(), 1);
    assert.equal(saves.mock.callCount(), 1);
    saveGame();
    assert.equal(loadGame(), true);
    assert.deepEqual(calculations.getIdleUnits(), { thief: 0, soldier: 0, mage: 0, ...noSpecialists });

    Date.now.mock.mockImplementation(() => now + 6000);
    log.mock.resetCalls();
    actions.unassignAllFromCamp();
    actions.unassignAllFromCamp();
    assert.equal(log.mock.callCount(), 1);
    assert.equal(saves.mock.callCount(), 2);
    assert.equal(calculations.calculateCurrentGPS(), 0);
    assert.equal(state.gold, 10 + 2 * 3.5 + 4 * 25.5);
    Date.now.mock.mockImplementation(() => now + 8000);
    saveGame();
    assert.equal(loadGame(), true);
    assert.equal(state.gold, 119);
    assert.deepEqual(state.activeAdventures, away);
    assert.deepEqual(calculations.getIdleUnits(), { thief: 3, soldier: 3, mage: 1, ...noSpecialists });
});

test('sending all idle units preserves camp and other adventures and cannot double-book', t => {
    loadMixedRoster();
    const saves = t.mock.method(globalThis, 'setTimeout', () => null);
    const away = structuredClone(state.activeAdventures[0]);
    assert.equal(actions.startAdventure('guard_caravan', calculations.getIdleUnits()), true);
    assert.equal(actions.startAdventure('guard_caravan', calculations.getIdleUnits()), false);
    assert.equal(saves.mock.callCount(), 1);
    saveGame();
    assert.equal(loadGame(), true);
    assert.deepEqual(state.assignments.camp_tasks, { thief: 1, soldier: 1, mage: 0, ...noSpecialists });
    assert.equal(state.activeAdventures.length, 2);
    assert.deepEqual(state.activeAdventures[0], away);
    assert.deepEqual(state.activeAdventures[1].units, { thief: 2, soldier: 2, mage: 1 });
    assert.equal(state.activeAdventures[1].reward, 410);
    assert.deepEqual(calculations.getIdleUnits(), { thief: 0, soldier: 0, mage: 0, ...noSpecialists });
});

test('camp income enables recruitment at the current price without another action', async t => {
    let tick;
    globalThis.window = { addEventListener() {} };
    t.mock.method(globalThis, 'setInterval', callback => { tick = callback; });
    t.mock.method(globalThis, 'setTimeout', () => null);
    const thief = { dataset: { unitId: 'thief' }, disabled: true };
    const soldier = { dataset: { unitId: 'soldier' }, disabled: true };
    const bulk = { dataset: { unitId: 'thief', action: 'buy-all' } };
    t.mock.method(document, 'querySelectorAll', selector =>
        selector === '.recruit-button' ? [thief, soldier, bulk] : []);
    await import('../game.js');
    localStorage.setItem(state.SAVE_KEY, JSON.stringify({
        version: 3, gold: 11, lastSaveTime: now,
        units: { thief: { count: 1 } },
        assignments: { camp_tasks: { thief: 1 } },
    }));
    init();
    assert.equal(state.units.thief.cost, 12);
    Date.now.mock.mockImplementation(() => now + 1000);
    tick();
    assert.equal(state.gold, 11.5);
    assert.equal(thief.disabled, true);
    assert.equal(bulk.disabled, true);
    Date.now.mock.mockImplementation(() => now + 2000);
    tick();
    assert.equal(state.gold, 12);
    assert.equal(thief.disabled, false);
    assert.equal(bulk.disabled, false);
    assert.match(bulk.textContent, /Buy all \(1\)\s+12 gold/);
    assert.equal(soldier.disabled, true);
    Date.now.mock.mockImplementation(() => now + 80_000);
    tick();
    assert.equal(state.gold, 51);
    assert.equal(soldier.disabled, false);
    assert.match(bulk.textContent, /Buy all \(3\)\s+42 gold/);
});

test('denied storage starts a temporary game and protects unread progress', async t => {
    seed(2, 0);
    const saved = localStorage.getItem(state.SAVE_KEY);
    const deny = () => { throw new Error('Storage unavailable'); };
    const read = t.mock.method(localStorage, 'getItem', deny);
    const remove = t.mock.method(localStorage, 'removeItem', deny);
    const write = t.mock.method(localStorage, 'setItem');
    t.mock.method(console, 'error', () => {});
    let tick, unload;
    globalThis.window = {
        confirm: () => true,
        addEventListener(name, fn) { if (name === 'beforeunload') unload = fn; },
    };
    t.mock.method(globalThis, 'setInterval', fn => { tick = fn; });
    await import('../game.js');
    init();
    assert.equal(balance.textContent, '10');
    assert.equal(remove.mock.callCount(), 0);
    read.mock.restore();
    for (let i = 0; i < 12; i++) tick();
    saveGame(true);
    unload();
    resetGame(); // Removal is still unavailable.
    saveGame();
    assert.equal(write.mock.callCount(), 0);
    assert.equal(localStorage.getItem(state.SAVE_KEY), saved);
    assert.equal(loadGame(), true);
    assert.equal(state.gold, 20);
    saveGame();
    assert.equal(write.mock.callCount(), 1);
});

test('malformed saves survive until an explicit, successful reset', t => {
    t.mock.method(console, 'error', () => {});
    localStorage.setItem(state.SAVE_KEY, '{');
    globalThis.window = { confirm: () => false };
    assert.equal(loadGame(), false);
    resetGame();
    saveGame();
    assert.equal(localStorage.getItem(state.SAVE_KEY), '{');
    window.confirm = () => true;
    resetGame();
    saveGame();
    assert.equal(JSON.parse(localStorage.getItem(state.SAVE_KEY)).gold, 10);
});

test('a failed delayed save releases the timer and periodic saves resume', async t => {
    let tick, delayed;
    globalThis.window = { addEventListener() {} };
    t.mock.method(globalThis, 'setInterval', fn => { tick = fn; });
    t.mock.method(globalThis, 'setTimeout', fn => { delayed = fn; return 17; });
    t.mock.method(console, 'error', () => {});
    await import('../game.js');
    init();
    const failed = t.mock.method(localStorage, 'setItem', () => { throw Error('Full'); });
    triggerDebouncedSave();
    delayed();
    assert.equal(failed.mock.callCount(), 1);
    failed.mock.restore();
    for (let i = 0; i < state.SAVE_INTERVAL_SECONDS; i++) tick();
    assert.equal(JSON.parse(localStorage.getItem(state.SAVE_KEY)).gold, 10);
});

test('successful adventure dispatch clears only that selection', async t => {
    const available = element();
    let start;
    available.addEventListener = (_, fn) => { start = fn; };
    const get = document.getElementById;
    t.mock.method(document, 'getElementById', id => id === 'available-adventures' ? available : get(id));
    globalThis.window = { addEventListener() {} };
    t.mock.method(globalThis, 'setInterval', () => null);
    t.mock.method(globalThis, 'setTimeout', () => null);
    await import('../game.js');
    init();
    state.units.thief.count = 2;
    const input = type => ({
        value: '1', dataset: { unitId: 'thief' }, getAttribute: () => '2',
        closest: () => ({ dataset: { adventureTypeId: type } }),
    });
    const loot = input('minor_loot_run');
    const caravan = input('guard_caravan');
    t.mock.method(document, 'querySelectorAll', selector =>
        selector.startsWith('#available-adventures') ? [loot, caravan] : []);
    const click = type => start({ preventDefault() {}, target: {
        matches: () => true, dataset: { adventureTypeId: type },
        closest: () => ({ querySelectorAll: () => [loot] }),
    }});
    click('unknown');
    assert.equal(loot.value, '1');
    click('minor_loot_run');
    assert.equal(caravan.value, '1');
    click('minor_loot_run');
    assert.equal(state.activeAdventures.length, 1);
    loot.value = '1';
    click('minor_loot_run');
    assert.equal(state.activeAdventures.length, 2);
});

test('a send-all click uses the current idle roster and ignores a partial selection', async t => {
    const available = element();
    let start;
    available.addEventListener = (event, fn) => { if (event === 'click') start = fn; };
    const get = document.getElementById;
    t.mock.method(document, 'getElementById', id => id === 'available-adventures' ? available : get(id));
    globalThis.window = { addEventListener() {} };
    t.mock.method(globalThis, 'setInterval', () => null);
    t.mock.method(globalThis, 'setTimeout', () => null);
    await import('../game.js');
    init();
    state.units.thief.count = 4;
    state.assignments.camp_tasks.thief = 1;
    state.units.soldier.count = 1;
    const input = { value: '1', dataset: { unitId: 'thief' }, getAttribute: () => '3' };
    const card = { dataset: { adventureTypeId: 'minor_loot_run' }, querySelectorAll: () => [input] };
    const click = () => start({ preventDefault() {}, target: {
        matches: () => true, dataset: { action: 'send-all' }, closest: () => card,
    }});
    click();
    assert.deepEqual(state.activeAdventures[0].units, { thief: 3, soldier: 1 });
    assert.equal(input.value, '0');
    click();
    assert.equal(state.activeAdventures.length, 1);
});

test('adventure previews and dispatch agree on empty, mixed and oversized selections', async () => {
    const { selectedUnits, updateSelection } = await import('../ui.js');
    const preview = {};
    const fields = ['thief', 'soldier'].map(unitId => ({
        dataset: { unitId }, value: '0', getAttribute: () => '2', max: '2',
        parentElement: { querySelector: () => ({}) },
    }));
    const card = {
        dataset: { adventureTypeId: 'guard_caravan' },
        querySelectorAll: () => fields, querySelector: () => preview,
    };
    updateSelection(card);
    assert.equal(preview.textContent, 'Selected · 0 gold');
    fields[0].value = '12';
    fields[1].value = '1';
    updateSelection(card);
    assert.deepEqual(selectedUnits(fields), { thief: 2, soldier: 1 });
    assert.equal(preview.textContent, 'Selected · 260 gold');
    fields[0].value = '-5';
    fields[1].value = '';
    updateSelection(card);
    assert.deepEqual(selectedUnits(fields), {});
    assert.equal(preview.textContent, 'Selected · 0 gold');
});

test('saving between ticks refreshes the gold and recruitment controls', t => {
    const soldier = { dataset: { unitId: 'soldier' }, disabled: true };
    t.mock.method(document, 'querySelectorAll', () => [soldier]);
    loadGame();
    state.setGold(49.5);
    state.units.thief.count = state.assignments.camp_tasks.thief = 2;
    balance.textContent = '49';
    Date.now.mock.mockImplementation(() => now + 500);
    saveGame(true);
    assert.equal(state.gold, 50);
    assert.equal(balance.textContent, '50');
    assert.equal(soldier.disabled, false);
});

test('the background check rejects an old save even if its income is correct', async () => {
    const { checkManualSave } = await import('./stability.mjs');
    const receipt = '[09:17:30] Game Manually Saved.';
    const previous = { gold: 118, lastSaveTime: now - 2200 };
    assert.throws(() => checkManualSave(now, previous, receipt), /stale/i);
    assert.throws(() => checkManualSave(now, { ...previous, lastSaveTime: now },
        'Warning: Could not save game progress!'), /manual save/i);
    checkManualSave(now, { gold: 119.1, lastSaveTime: now }, receipt);
});
