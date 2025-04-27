import * as state from './state.js';
import * as calculations from './calculations.js';
import { addLogMessage, updateUI } from './ui.js';
import { triggerDebouncedSave } from './saveLoad.js'; // Import save trigger

// --- Player Actions ---

export function recruitUnit(unitId) {
    const definition = state.unitDefinitions[unitId];
    if (!definition) {
        addLogMessage(`Error: Unknown unit type "${unitId}".`);
        return;
    }

    // Ensure the unit exists in the state, initialize if not
    if (!state.units[unitId]) {
        state.units[unitId] = { count: 0, cost: definition.baseCost };
    }
    const unitState = state.units[unitId];

    if (state.gold >= unitState.cost) {
        const costPaid = unitState.cost; // Store cost before recalculating
        state.setGold(state.gold - costPaid);
        unitState.count++;
        unitState.cost = calculations.calculateNextCost(unitId); // Update cost for the next one

        addLogMessage(`Recruited a ${definition.name} for ${costPaid} gold!`);
        updateUI();
        triggerDebouncedSave(); // Save after purchase
    } else {
        addLogMessage(`Not enough gold for a ${definition.name}. Need ${unitState.cost}, have ${Math.floor(state.gold)}.`);
    }
}

export function assignUnitToJob(unitId, jobId, amount = 1) {
    const idleUnits = calculations.getIdleUnits();
    const definition = state.unitDefinitions[unitId];
    if (!definition || !state.assignments[jobId]) {
        addLogMessage(`Error: Invalid unit or job type for assignment.`);
        return;
    }
    if (idleUnits[unitId] >= amount) {
        state.assignments[jobId][unitId] = (state.assignments[jobId][unitId] || 0) + amount;
        addLogMessage(`Assigned ${amount} ${definition.name}(s) to ${jobId.replace('_', ' ')}.`);
        updateUI();
        triggerDebouncedSave(); // Save after assignment change
    } else {
        addLogMessage(`Not enough idle ${definition.name}s to assign.`);
    }
}

export function unassignUnitFromJob(unitId, jobId, amount = 1) {
    const definition = state.unitDefinitions[unitId];
     if (!definition || !state.assignments[jobId]) {
        addLogMessage(`Error: Invalid unit or job type for unassignment.`);
        return;
    }
    const currentlyAssigned = state.assignments[jobId][unitId] || 0;
    if (currentlyAssigned >= amount) {
        state.assignments[jobId][unitId] -= amount;
        addLogMessage(`Unassigned ${amount} ${definition.name}(s) from ${jobId.replace('_', ' ')}.`);
        updateUI();
        triggerDebouncedSave(); // Save after assignment change
    } else {
        addLogMessage(`Cannot unassign ${amount} ${definition.name}(s): only ${currentlyAssigned} assigned to ${jobId.replace('_', ' ')}.`);
    }
}

export function startAdventure(adventureTypeId, unitsToSend) {
    const adventureDef = state.adventureDefinitions[adventureTypeId];
    if (!adventureDef) {
        addLogMessage(`Error: Unknown adventure type "${adventureTypeId}".`);
        return;
    }

    const idleUnits = calculations.getIdleUnits();
    let canStart = true;
    let totalUnitsGoing = 0;
    const actualUnitsToSend = {}; // Track validated units going

    // Validate sufficient idle units and build list
    for (const unitId in unitsToSend) {
        const countNeeded = unitsToSend[unitId];
        if (countNeeded > 0) {
             if (!state.units[unitId]) {
                 addLogMessage(`Error: Trying to send unknown unit type ${unitId}.`);
                 canStart = false;
                 break;
             }
            if (idleUnits[unitId] < countNeeded) {
                addLogMessage(`Not enough idle ${state.units[unitId].name}s. Needed: ${countNeeded}, Available: ${idleUnits[unitId]}.`);
                canStart = false;
                break; // Stop checking if one type fails
            }
            actualUnitsToSend[unitId] = countNeeded;
            totalUnitsGoing += countNeeded;
        }
    }

    // Check if at least one unit is being sent
    if (totalUnitsGoing === 0) {
        addLogMessage("You must select at least one unit to send on an adventure.");
        canStart = false;
    }

    // Optional: Check specific adventure requirements (implement later)
    // if (adventureDef.requirements) { ... }

    if (canStart) {
        const reward = adventureDef.calculateReward(actualUnitsToSend);
        const newAdventure = {
            id: `adv_${Date.now()}_${Math.random().toString(16).slice(2)}`, // Unique ID
            type: adventureTypeId,
            units: actualUnitsToSend,
            departureTime: Date.now(),
            duration: adventureDef.duration,
            reward: reward
        };
        state.activeAdventures.push(newAdventure); // Add to the state array directly
        const unitSummary = Object.entries(actualUnitsToSend)
                                     .map(([id, count]) => `${count} ${state.units[id]?.name || id}`)
                                     .join(', ');
        addLogMessage(`Started "${adventureDef.name}"! Units (${unitSummary}) departed. Expecting ${reward} gold.`);
        updateUI();
        triggerDebouncedSave(); // Save after starting adventure
    }
}