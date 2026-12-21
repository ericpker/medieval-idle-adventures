import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateNextCost } from '../calculations.js';
import { adventureDefinitions as trips, unitDefinitions as units } from '../state.js';

test('new recruits follow the existing price curve and keep their own camp rates', () => {
    for (const [id, first, second, gps] of [
        ['ranger', 1000, 1150, 55],
        ['healer', 4000, 4600, 220],
        ['knight', 16000, 18400, 900],
    ]) {
        assert.equal(units[id]?.advanced, true, id);
        assert.equal(calculateNextCost(id, 0), first);
        assert.equal(calculateNextCost(id, 1), second);
        assert.equal(units[id].gps, gps);
    }
});

test('original recruits and short adventures retain their prices, rates and rewards', () => {
    for (const [id, cost, gps] of [['thief', 10, 0.5], ['soldier', 50, 3], ['mage', 250, 15]]) {
        assert.equal(units[id].advanced, undefined);
        assert.equal(units[id].baseCost, cost);
        assert.equal(units[id].gps, gps);
    }
    const { minor_loot_run: loot, guard_caravan: caravan } = trips;
    assert.equal(loot.advanced, undefined);
    assert.equal(caravan.advanced, undefined);
    assert.equal(loot.duration, 60_000);
    assert.equal(caravan.duration, 180_000);
    for (const thief of [0, 1, 3]) {
        for (const soldier of [0, 1, 3]) {
            for (const mage of [0, 1, 3]) {
                const crew = { thief, soldier, mage };
                assert.equal(loot.calculateReward(crew), 50 + 35 * thief + 25 * soldier + 15 * mage);
                assert.equal(caravan.calculateReward(crew), 150 + 10 * thief + 90 * soldier + 60 * mage);
            }
        }
    }
});

test('each new recruit adds a full camp wage to a short adventure', () => {
    for (const trip of [trips.minor_loot_run, trips.guard_caravan]) {
        for (const id of ['ranger', 'healer', 'knight']) {
            const extra = trip.calculateReward({ thief: 1, [id]: 2 }) - trip.calculateReward({ thief: 1 });
            assert.equal(extra, 2 * units[id].gps * trip.duration / 1000, id);
        }
    }
});

for (const [id, minutes, specialists, payouts] of [
    ['greenwood_trail', 5, ['Ranger', 'Thief'],
        { thief: 225, soldier: 1080, mage: 5400, ranger: 24750, healer: 79200, knight: 324000 }],
    ['deliver_remedies', 15, ['Healer', 'Mage'],
        { thief: 540, soldier: 3240, mage: 20250, ranger: 59400, healer: 297000, knight: 972000 }],
    ['royal_escort', 60, ['Knight', 'Soldier'],
        { thief: 2160, soldier: 16200, mage: 64800, ranger: 237600, healer: 950400, knight: 4860000 }],
]) {
    test(`${id} advertises its specialists and pays the same gold for split or mixed crews`, () => {
        const trip = trips[id];
        assert.equal(trip?.advanced, true);
        assert.equal(trip.duration, minutes * 60_000);
        for (const role of [...specialists, '50%', '20%']) assert.ok(trip.description.includes(role), role);
        assert.equal(trip.calculateReward({}), 0);
        const crew = { thief: 3, soldier: 1, mage: 2, ranger: 4, healer: 1, knight: 2 };
        let total = 0;
        for (const [unit, reward] of Object.entries(payouts)) {
            assert.equal(trip.calculateReward({ [unit]: 1 }), reward, unit);
            total += crew[unit] * reward;
        }
        assert.equal(trip.calculateReward(crew), total);
    });
}
