import * as state from './state.js';
import { isCompleteCrew, jobDefinitions } from './jobs.js';

/**
 * Calculate total cost for the next unit of a specific type.
 * @param {string} unitId - The ID of the unit type.
 * @param {number} [count] - Owned count when checking a save before loading it.
 * @returns {number} - The calculated cost.
 */
export function calculateNextCost(unitId, count = state.units[unitId]?.count ?? 0) {
    const definition = state.unitDefinitions[unitId];
    if (!definition) return 0; // Should not happen if called correctly
    if (count === 0) return definition.baseCost; // Return base cost if none owned

    // Cost increases by 15% per unit owned
    return Math.ceil(definition.baseCost * Math.pow(1.15, Math.max(0, count)));
}

// Start at the saved price, then charge each rounded price just like repeated clicks.
export function recruitmentQuote(unitId, limit = Infinity) {
    const unit = state.units[unitId];
    const owned = unit?.count ?? 0;
    let nextCost = unit?.cost ?? calculateNextCost(unitId);
    let remainingGold = state.gold;
    let count = 0;
    let cost = 0;

    while (count + 1 <= limit && nextCost > 0 && remainingGold >= nextCost) {
        const followingCost = calculateNextCost(unitId, owned + count + 1);
        if (!Number.isFinite(followingCost)) break; // A save must have a finite next price.
        remainingGold -= nextCost;
        cost += nextCost;
        count++;
        nextCost = followingCost;
    }
    return { count, cost, nextCost, remainingGold };
}

/**
 * Calculate units that are not assigned to Jobs or Adventures.
 * @returns {Object.<string, number>} - An object mapping unitId to idle count.
 */
export function getIdleUnits() {
    const idle = {};
    for (const unitId in state.units) {
        let total = state.units[unitId]?.count || 0;
        let assignedToJobs = 0;
        for (const jobId in state.assignments) {
            assignedToJobs += state.assignments[jobId]?.[unitId] || 0;
        }
        let assignedToAdventures = 0;
        state.activeAdventures.forEach(adv => {
            assignedToAdventures += adv.units?.[unitId] || 0;
        });
        idle[unitId] = Math.max(0, total - assignedToJobs - assignedToAdventures);
    }
    return idle;
}

export function canStaffJob(jobId, idle = getIdleUnits()) {
    if (typeof jobId !== 'string' || !Object.hasOwn(jobDefinitions, jobId)) return false;
    if (Object.hasOwn(state.assignments, jobId)) return false;
    return Object.entries(jobDefinitions[jobId].crew).every(([id, count]) => idle[id] >= count);
}

/**
 * Calculate the current Gold Per Second based *only* on units assigned to Jobs.
 * @returns {number} - The calculated GPS value.
 */
export function calculateCurrentGPS() {
    let currentGPS = 0;
    const campTaskAssignments = state.assignments.camp_tasks || {};
    for (const unitId in campTaskAssignments) {
        const count = campTaskAssignments[unitId] || 0;
        const definition = state.unitDefinitions[unitId];
        if (count > 0 && definition) {
            currentGPS += count * definition.gps;
        }
    }
    for (const [jobId, job] of Object.entries(jobDefinitions)) {
        if (isCompleteCrew(jobId, state.assignments[jobId])) currentGPS += job.gps;
    }
    return currentGPS;
}

let incomeThrough;

export function resetIncomeClock(now = Date.now()) {
    incomeThrough = now;
}

// Timers can be delayed or run back-to-back when a tab resumes.
export function settleCampIncome(now = Date.now()) {
    if (now > incomeThrough) {
        state.setGold(state.gold + calculateCurrentGPS() * (now - incomeThrough) / 1000);
        incomeThrough = now;
    }
}
