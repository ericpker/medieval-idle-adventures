import * as state from './state.js';
import { isCompleteCrew, jobDefinitions } from './jobs.js';
import * as calculations from './calculations.js';
import { addLogMessage } from './ui.js'; // Only need logging here
import { triggerDebouncedSave } from './saveLoad.js';

// --- Player Actions ---

export function recruitUnit(unitId) {
    recruit(unitId, 1);
}

export function recruitAll(unitId) {
    recruit(unitId, Infinity);
}

function recruit(unitId, limit) {
    if (!Object.hasOwn(state.unitDefinitions, unitId)) {
        addLogMessage(`Error: Unknown unit type "${unitId}".`);
        return;
    }

    const { name } = state.unitDefinitions[unitId];
    const { count, cost, nextCost, remainingGold } = calculations.recruitmentQuote(unitId, limit);
    if (!count) {
        if (state.gold < nextCost) {
            addLogMessage(`Not enough gold for a ${name}. Need ${nextCost.toLocaleString()}, have ${Math.floor(state.gold).toLocaleString()}.`);
        } else {
            addLogMessage(`${name} recruitment limit reached.`);
        }
        return;
    }

    const unit = state.units[unitId] ??= { count: 0 };
    state.setGold(remainingGold);
    unit.count += count;
    unit.cost = nextCost;

    const recruits = count === 1 ? `a ${name}` : `${count.toLocaleString()} × ${name}`;
    addLogMessage(`Recruited ${recruits} for ${cost.toLocaleString()} gold!`);
    triggerDebouncedSave();
}

/**
 * Assigns idle units of one type to camp tasks.
 * @param {string} unitId - The ID of the unit type.
 * @param {string} jobId - The ID of the job.
 * @param {number} [amount=1] - The number of units to assign.
 */
export function assignUnitToJob(unitId, jobId, amount = 1) {
    const idleUnits = calculations.getIdleUnits();
    const definition = state.unitDefinitions[unitId];
    if (jobId !== 'camp_tasks' || !Object.hasOwn(state.unitDefinitions, unitId)) {
        addLogMessage(`Error: Invalid unit or job type for assignment.`);
        return;
    }
    // Ensure amount is positive
    amount = Math.max(1, amount);

    if (idleUnits[unitId] >= amount) {
        calculations.settleCampIncome();
        state.assignments[jobId][unitId] = (state.assignments[jobId][unitId] || 0) + amount;
        addLogMessage(`Assigned ${amount} ${definition.name}(s) to ${jobId.replace('_', ' ')}.`);
        triggerDebouncedSave();
    } else {
        addLogMessage(`Not enough idle ${definition.name}s to assign.`);
    }
}

/**
 * Returns units of one type from camp tasks to the idle roster.
 * @param {string} unitId - The ID of the unit type.
 * @param {string} jobId - The ID of the job.
 * @param {number} [amount=1] - The number of units to unassign.
 */
export function unassignUnitFromJob(unitId, jobId, amount = 1) {
    const definition = state.unitDefinitions[unitId];
    if (jobId !== 'camp_tasks' || !Object.hasOwn(state.unitDefinitions, unitId)) {
        addLogMessage(`Error: Invalid unit or job type for unassignment.`);
        return;
    }
    // Ensure amount is positive
    amount = Math.max(1, amount);

    const currentlyAssigned = state.assignments[jobId][unitId] || 0;
    if (currentlyAssigned >= amount) {
        calculations.settleCampIncome();
        state.assignments[jobId][unitId] -= amount;
        addLogMessage(`Unassigned ${amount} ${definition.name}(s) from ${jobId.replace('_', ' ')}.`);
        triggerDebouncedSave();
    } else {
        addLogMessage(`Cannot unassign ${amount} ${definition.name}(s): only ${currentlyAssigned} assigned to ${jobId.replace('_', ' ')}.`);
    }
}

export function staffJob(jobId) {
    if (!calculations.canStaffJob(jobId)) return false;
    const job = jobDefinitions[jobId];
    calculations.settleCampIncome();
    state.assignments[jobId] = { ...job.crew };
    addLogMessage(`Staffed the ${job.name}.`);
    triggerDebouncedSave();
    return true;
}

export function releaseJob(jobId) {
    if (typeof jobId !== 'string' || !isCompleteCrew(jobId, state.assignments[jobId])) return false;
    calculations.settleCampIncome();
    delete state.assignments[jobId];
    addLogMessage(`Released the ${jobDefinitions[jobId].name} crew.`);
    triggerDebouncedSave();
    return true;
}

export function assignAllToCamp() {
    setAllAtCamp(true);
}

export function unassignAllFromCamp() {
    setAllAtCamp(false);
}

function setAllAtCamp(assign) {
    const camp = state.assignments.camp_tasks;
    const moving = assign ? calculations.getIdleUnits() : camp;
    const total = Object.values(moving).reduce((sum, count) => sum + count, 0);
    if (!total) return;

    calculations.settleCampIncome();
    for (const [unitId, count] of Object.entries(moving)) {
        camp[unitId] = assign ? (camp[unitId] ?? 0) + count : 0;
    }

    const units = `${total.toLocaleString()} ${total === 1 ? 'unit' : 'units'}`;
    addLogMessage(assign ? `Assigned ${units} to camp tasks.` : `Unassigned ${units} from camp tasks.`);
    triggerDebouncedSave();
}

/**
 * Starts a new adventure with the specified units.
 * @param {string} adventureTypeId - The ID of the adventure definition.
 * @param {Object.<string, number>} unitsToSend - Object mapping unitId to the count being sent.
 * @returns {boolean} Whether the units departed.
 */
export function startAdventure(adventureTypeId, unitsToSend) {
    const adventureDef = state.adventureDefinitions[adventureTypeId];
    if (!adventureDef) {
        addLogMessage(`Error: Unknown adventure type "${adventureTypeId}".`);
        return false;
    }

    const idleUnits = calculations.getIdleUnits();
    let canStart = true;
    let totalUnitsGoing = 0;
    const actualUnitsToSend = {};

    for (const unitId in unitsToSend) {
        const countNeeded = unitsToSend[unitId];
        if (countNeeded > 0) {
             if (!state.units[unitId]) {
                 addLogMessage(`Error: Trying to send unknown unit type ${unitId}.`);
                 canStart = false; break;
             }
             if (idleUnits[unitId] < countNeeded) {
                 addLogMessage(`Not enough idle ${state.units[unitId].name}s. Need: ${countNeeded}, Have: ${idleUnits[unitId]}.`);
                 canStart = false; break;
             }
            actualUnitsToSend[unitId] = countNeeded;
            totalUnitsGoing += countNeeded;
        }
    }

    if (totalUnitsGoing === 0 && canStart) { // Check canStart in case loop broke early
        addLogMessage("You must select at least one unit to send on an adventure.");
        canStart = false;
    }

    // Add future requirement checks here if needed

    if (canStart) {
        const reward = adventureDef.calculateReward(actualUnitsToSend);
        const newAdventure = {
            id: `adv_${Date.now()}_${Math.random().toString(16).slice(2)}`,
            type: adventureTypeId,
            units: actualUnitsToSend,
            departureTime: Date.now(),
            duration: adventureDef.duration,
            reward: reward
        };
        state.activeAdventures.push(newAdventure);
        const unitSummary = Object.entries(actualUnitsToSend)
                                     .map(([id, count]) => `${count} ${state.units[id]?.name || id}`)
                                     .join(', ');
        addLogMessage(`Started "${adventureDef.name}"! Units (${unitSummary}) departed. Expecting ${reward.toLocaleString()} gold.`);
        triggerDebouncedSave();
    }
    return canStart;
}