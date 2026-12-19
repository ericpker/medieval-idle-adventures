import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import * as state from '../state.js';

// Render into throwaway elements and capture the real game loop without a browser.
let init;
const element = () => ({
    dataset: {}, classList: { add() {} }, children: [],
    insertBefore() {}, appendChild() {}, addEventListener() {}, querySelector: element,
});
globalThis.document = {
    addEventListener: (_, callback) => { init = callback; },
    getElementById: element, createElement: element, querySelector: element,
    querySelectorAll: () => [],
};
const { loadGame, saveGame } = await import('../saveLoad.js');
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

test('camp income enables recruitment at the current price without another action', async t => {
    let tick;
    globalThis.window = { addEventListener() {} };
    t.mock.method(globalThis, 'setInterval', callback => { tick = callback; });
    t.mock.method(globalThis, 'setTimeout', () => null);
    const thief = { dataset: { unitId: 'thief' }, disabled: true };
    const soldier = { dataset: { unitId: 'soldier' }, disabled: true };
    t.mock.method(document, 'querySelectorAll', selector =>
        selector === '.recruit-button' ? [thief, soldier] : []);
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
    Date.now.mock.mockImplementation(() => now + 2000);
    tick();
    assert.equal(state.gold, 12);
    assert.equal(thief.disabled, false);
    assert.equal(soldier.disabled, true);
    Date.now.mock.mockImplementation(() => now + 80_000);
    tick();
    assert.equal(state.gold, 51);
    assert.equal(soldier.disabled, false);
});
