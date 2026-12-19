import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import * as state from '../state.js';

// The loader writes log messages. Stub just that DOM surface and browser storage.
globalThis.document = {
    getElementById: () => ({ insertBefore() {}, children: [] }),
    createElement: () => ({}),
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
