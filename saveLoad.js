import * as state from './state.js';
import { addLogMessage, updateResourceDisplay, updateUI } from './ui.js';
import { calculateCurrentGPS, resetIncomeClock, settleCampIncome } from './calculations.js';

// Only a successful load or a confirmed reset may unlock writes after a read error.
let saveBlocked = false;
const storageWarning = "Could not load your save. Saving is disabled to protect it. Restore storage access and reload to retry, or choose New Game to erase it.";

/**
 * Triggers a debounced save operation.
 */
export function triggerDebouncedSave() {
    clearTimeout(state.purchaseSaveTimeout);
    state.setPurchaseSaveTimeout(setTimeout(() => {
        state.setPurchaseSaveTimeout(null);
        saveGame(false);
    }, state.DEBOUNCE_SAVE_DELAY_MS));
}

/**
 * Saves the current game state to localStorage (v3+ format).
 * @param {boolean} [isManual=false] - True if triggered by the user clicking Save.
 */
export function saveGame(isManual = false) {
    const lastSaveTime = Date.now();
    const previousGold = state.gold;
    settleCampIncome(lastSaveTime);
    if (state.gold !== previousGold) updateResourceDisplay();
    state.setSaveTimer(0);
    if (saveBlocked) {
        if (isManual) addLogMessage(storageWarning);
        return;
    }
    const saveData = {
        version: 3,
        gold: state.gold,
        units: state.units,
        assignments: state.assignments,
        activeAdventures: state.activeAdventures,
        lastSaveTime
    };
    try {
        localStorage.setItem(state.SAVE_KEY, JSON.stringify(saveData));
        if (isManual) addLogMessage(`Game Manually Saved.`);
    } catch (error) {
        console.error("Error saving game:", error);
        addLogMessage("Warning: Could not save game progress!");
    }
}

/**
 * Loads the game state from localStorage, handles backward compatibility,
 * calculates offline progress (for v3+ saves), and initializes the game state.
 * @returns {boolean} - True if a save was loaded, false otherwise (new game started).
 */
export function loadGame() {
    try {
        const savedDataString = localStorage.getItem(state.SAVE_KEY);
        if (savedDataString !== null) {
            const loadedData = JSON.parse(savedDataString);
            let canCalculateOffline = false;
            const saveVersion = loadedData.version || 1;
            const lastSaveTime = loadedData.lastSaveTime;

            if (saveVersion >= 3 && lastSaveTime) {
                canCalculateOffline = true;
            } else {
                addLogMessage(`Loading older save format (v${saveVersion}). Offline progress skipped this time.`);
            }

            let currentGold = loadedData.gold !== undefined ? loadedData.gold : 10;
            const loadedUnits = loadedData.units || {};
            const loadedAssignments = loadedData.assignments || {};
            let currentActiveAdventures = loadedData.activeAdventures || [];

            // Process Units State
            const tempUnits = {};
            Object.keys(state.unitDefinitions).forEach(id => {
                const definition = state.unitDefinitions[id];
                tempUnits[id] = loadedUnits[id] || { count: 0, cost: definition.baseCost };
                 // Recalculate cost based on count to ensure consistency
                if (tempUnits[id].count > 0) {
                     const currentCountForCostCalc = tempUnits[id].count;
                     const definitionForCostCalc = state.unitDefinitions[id];
                     const baseCostForCostCalc = definitionForCostCalc.baseCost;
                     const costMultiplier = 1.15;
                     const calculatedCost = Math.ceil(baseCostForCostCalc * Math.pow(costMultiplier, Math.max(0, currentCountForCostCalc)));
                     tempUnits[id].cost = Math.max(tempUnits[id].cost || definition.baseCost, calculatedCost);
                 } else { tempUnits[id].cost = definition.baseCost; }
            });
            state.setUnits(tempUnits);

            // Process Assignments State
            const tempAssignments = { camp_tasks: {} };
            for (const jobId in tempAssignments) {
                for (const unitId in state.unitDefinitions) {
                    const assignedCount = loadedAssignments[jobId]?.[unitId] || 0;
                    const totalOwned = tempUnits[unitId]?.count || 0;
                    tempAssignments[jobId][unitId] = Math.min(assignedCount, totalOwned);
                }
            }
            state.setAssignments(tempAssignments);

            const currentTime = Date.now();
            // Calculate Offline Progress (if applicable)
            if (canCalculateOffline) {
                let offlineGoldEarned = 0;
                let offlineAdventuresCompletedCount = 0;
                let completedAdventureRewards = 0;
                let timeElapsedMs = currentTime - lastSaveTime;

                if (timeElapsedMs > 0) {
                    const timeElapsedSeconds = timeElapsedMs / 1000;
                    const gpsAtSaveTime = calculateCurrentGPS();
                    offlineGoldEarned = gpsAtSaveTime * timeElapsedSeconds;

                    const completedOfflineAdventures = [];
                    const stillActiveAdventures = [];
                    currentActiveAdventures.forEach(adv => {
                        const endTime = adv.departureTime + adv.duration;
                        if (currentTime >= endTime) {
                            completedOfflineAdventures.push(adv);
                            completedAdventureRewards += adv.reward;
                        } else { stillActiveAdventures.push(adv); }
                    });
                    offlineAdventuresCompletedCount = completedOfflineAdventures.length;
                    currentActiveAdventures = stillActiveAdventures;

                    currentGold += offlineGoldEarned + completedAdventureRewards;

                    if (timeElapsedMs > 1000 || offlineAdventuresCompletedCount > 0) {
                        const offlineMinutes = Math.floor(timeElapsedMs / (60 * 1000));
                        addLogMessage(`Welcome back! While away for ~${offlineMinutes} minutes:`);
                        if (offlineGoldEarned > 0) addLogMessage(`- Earned ${Math.floor(offlineGoldEarned).toLocaleString()} gold from jobs.`);
                        if (offlineAdventuresCompletedCount > 0) addLogMessage(`- Completed ${offlineAdventuresCompletedCount} adventure(s), earning ${completedAdventureRewards.toLocaleString()} gold.`);
                        if(offlineGoldEarned <= 0 && offlineAdventuresCompletedCount === 0) addLogMessage(`- No significant progress was made.`);
                    }
                }
            } // End offline calc block

            // Set Final State
            resetIncomeClock(currentTime);
            state.setGold(currentGold);
            state.setActiveAdventures(currentActiveAdventures);
            validateAssignments(); // Final validation

            saveBlocked = false;
            addLogMessage("Game progress loaded.");
            return true;
        }
        saveBlocked = false;
    } catch (error) {
        saveBlocked = true;
        console.error("Error loading game:", error);
        addLogMessage(storageWarning);
    }
    initializeDefaultState();
    return false;
}

/**
 * Initializes the game state to default values.
 */
export function initializeDefaultState() {
    resetIncomeClock();
    state.setGold(10);
    const initialUnits = {};
    Object.keys(state.unitDefinitions).forEach(id => {
        initialUnits[id] = { count: 0, cost: state.unitDefinitions[id].baseCost };
    });
    state.setUnits(initialUnits);
    const initialAssignments = { camp_tasks: {} };
    Object.keys(state.unitDefinitions).forEach(id => {
        initialAssignments.camp_tasks[id] = 0;
    });
    state.setAssignments(initialAssignments);
    state.setActiveAdventures([]);
    state.setSaveTimer(0);
    clearTimeout(state.purchaseSaveTimeout);
    state.setPurchaseSaveTimeout(null);
}

/**
 * Validates loaded assignments against total unit counts and corrects if necessary.
 */
function validateAssignments() {
    let totalAssigned = {};
    for (const jobId in state.assignments) {
        for (const unitId in state.assignments[jobId]) {
            totalAssigned[unitId] = (totalAssigned[unitId] || 0) + state.assignments[jobId][unitId];
        }
    }
    state.activeAdventures.forEach(adv => {
        for (const unitId in adv.units) {
            totalAssigned[unitId] = (totalAssigned[unitId] || 0) + adv.units[unitId];
        }
    });

    let corrected = false;
    for (const unitId in state.units) {
        const totalOwned = state.units[unitId].count;
        if ((totalAssigned[unitId] || 0) > totalOwned) {
            console.warn(`Correcting assignments for ${unitId}: ${totalAssigned[unitId]} assigned > ${totalOwned} owned.`);
            corrected = true;
            for (const jobId in state.assignments) { // Reset jobs
                if (state.assignments[jobId]) state.assignments[jobId][unitId] = 0;
            }
            const adventuresToKeep = []; // Remove from adventures
            state.activeAdventures.forEach(adv => {
                if (adv.units && adv.units[unitId]) {
                    console.warn(`Removing ${unitId} from active adventure ${adv.id}.`);
                    delete adv.units[unitId];
                }
                adventuresToKeep.push(adv);
            });
            state.setActiveAdventures(adventuresToKeep);
        }
    }
    if (corrected) {
        addLogMessage("Warning: Corrected unit assignments/adventures due to data inconsistencies.");
        updateUI();
    }
}

/**
 * Resets the game state to defaults and clears save data.
 */
export function resetGame() {
    if (window.confirm("Are you sure you want to start a new game? All progress will be lost!")) {
        try { localStorage.removeItem(state.SAVE_KEY); }
        catch (error) {
            console.error("Error clearing save data:", error);
            addLogMessage("Could not clear the save. New game cancelled.");
            return;
        }
        saveBlocked = false;
        initializeDefaultState();
        addLogMessage("New game started. Previous save wiped.");
        updateUI();
    } else { addLogMessage("New game cancelled."); }
}