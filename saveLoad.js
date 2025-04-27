import * as state from './state.js';
import { addLogMessage, updateUI } from './ui.js';
// Import calculations needed for loading offline progress and validation
import { calculateCurrentGPS, calculateNextCost } from './calculations.js';

// --- Save/Load/Reset Functions ---

/**
 * Triggers a debounced save operation. Call this after actions
 * that change state frequently in succession (like purchases).
 */
export function triggerDebouncedSave() {
    clearTimeout(state.purchaseSaveTimeout);
    state.setPurchaseSaveTimeout(setTimeout(() => {
        // console.log("Debounced save executing..."); // Debug log
        saveGame(false); // Execute the actual save (as auto-save type)
    }, state.DEBOUNCE_SAVE_DELAY_MS));
}

/**
 * Saves the current game state to localStorage in the latest format (v3+).
 * @param {boolean} [isManual=false] - True if triggered by the user clicking Save.
 */
export function saveGame(isManual = false) {
    const saveData = {
        version: 3, // Always save in the latest version format
        gold: state.gold,
        units: state.units,
        assignments: state.assignments,
        activeAdventures: state.activeAdventures,
        lastSaveTime: Date.now() // Timestamp of when the save occurred
    };

    try {
        localStorage.setItem(state.SAVE_KEY, JSON.stringify(saveData));
        if (isManual) {
            addLogMessage(`Game Manually Saved.`);
        }
        state.setSaveTimer(0); // Reset periodic timer on ANY save
        if (!isManual && state.purchaseSaveTimeout) {
            state.setPurchaseSaveTimeout(null);
        }
    } catch (error) {
        console.error("Error saving game:", error);
        addLogMessage("Warning: Could not save game progress! Storage might be full or disabled.");
    }
}

/**
 * Loads the game state from localStorage, calculates offline progress if possible (v3+ saves),
 * and initializes the game state. Handles older save formats gracefully.
 * @returns {boolean} - True if a save (old or new) was loaded, false otherwise (new game started).
 */
export function loadGame() {
    try {
        const savedDataString = localStorage.getItem(state.SAVE_KEY);
        if (savedDataString) {
            const loadedData = JSON.parse(savedDataString);
            let canCalculateOffline = false; // Flag to determine if offline calc should run

            // --- Check Version and Timestamp Availability ---
            const saveVersion = loadedData.version || 1; // Default to 1 if version missing
            const lastSaveTime = loadedData.lastSaveTime;

            if (saveVersion >= 3 && lastSaveTime) {
                canCalculateOffline = true;
                // No specific log needed here, normal v3 load
            } else {
                addLogMessage(`Loading older save format (v${saveVersion}). Offline progress skipped this time.`);
                // Log indicates why offline calc is skipped
            }

            // --- Load Base State (Applies to ALL valid saves) ---
            let currentGold = loadedData.gold !== undefined ? loadedData.gold : 10;
            const loadedUnits = loadedData.units || {};
            const loadedAssignments = loadedData.assignments || {};
            let currentActiveAdventures = loadedData.activeAdventures || [];

            // --- Process Loaded Units State ---
            const tempUnits = {};
            Object.keys(state.unitDefinitions).forEach(id => {
                const definition = state.unitDefinitions[id];
                tempUnits[id] = loadedUnits[id] || { count: 0, cost: definition.baseCost };
                if (tempUnits[id].count > 0) {
                    // Calculate cost based on count, ensuring it's at least base cost
                    // Use tempUnits[id].count which is the loaded count
                    const currentCountForCostCalc = tempUnits[id].count;
                    const definitionForCostCalc = state.unitDefinitions[id];
                    const baseCostForCostCalc = definitionForCostCalc.baseCost;
                    const costMultiplier = 1.15;
                    const calculatedCost = Math.ceil(baseCostForCostCalc * Math.pow(costMultiplier, Math.max(0, currentCountForCostCalc)));

                    tempUnits[id].cost = Math.max(tempUnits[id].cost || definition.baseCost, calculatedCost);
                } else {
                    tempUnits[id].cost = definition.baseCost;
                }
            });
            state.setUnits(tempUnits); // Set units state early

            // --- Process Loaded Assignments State ---
            const tempAssignments = { camp_tasks: {} };
            for (const jobId in tempAssignments) {
                for (const unitId in state.unitDefinitions) {
                    const assignedCount = loadedAssignments[jobId]?.[unitId] || 0;
                    const totalOwned = tempUnits[unitId]?.count || 0;
                    tempAssignments[jobId][unitId] = Math.min(assignedCount, totalOwned);
                }
            }
            state.setAssignments(tempAssignments); // Set assignments state early

            // --- Calculate Offline Progress (Conditional) ---
            if (canCalculateOffline) {
                let offlineGoldEarned = 0;
                let offlineAdventuresCompletedCount = 0;
                let completedAdventureRewards = 0;
                const currentTime = Date.now();
                let timeElapsedMs = currentTime - lastSaveTime; // Use verified lastSaveTime

                // Optional Time Cap Logic (uncomment if desired)
                // const maxOfflineMs = 7 * 24 * 60 * 60 * 1000;
                // if (timeElapsedMs > maxOfflineMs) {
                //     timeElapsedMs = maxOfflineMs;
                //     addLogMessage(`Offline time capped.`);
                // }

                if (timeElapsedMs > 1000) { // Only process if offline > 1 second
                    const timeElapsedSeconds = timeElapsedMs / 1000;

                    // 1. Gold from Jobs (uses state set above)
                    const gpsAtSaveTime = calculateCurrentGPS();
                    offlineGoldEarned = gpsAtSaveTime * timeElapsedSeconds;

                    // 2. Process Adventures
                    const completedOfflineAdventures = [];
                    const stillActiveAdventures = [];
                    currentActiveAdventures.forEach(adv => { // Use the loaded list
                        const endTime = adv.departureTime + adv.duration;
                        if (currentTime >= endTime) {
                            completedOfflineAdventures.push(adv);
                            completedAdventureRewards += adv.reward;
                        } else {
                            stillActiveAdventures.push(adv);
                        }
                    });
                    offlineAdventuresCompletedCount = completedOfflineAdventures.length;
                    currentActiveAdventures = stillActiveAdventures; // Update the list

                    // Add offline earnings to the loaded gold
                    currentGold += offlineGoldEarned + completedAdventureRewards;

                    // Log results
                    const offlineMinutes = Math.floor(timeElapsedMs / (60 * 1000));
                     addLogMessage(`Welcome back! While away for ~${offlineMinutes} minutes:`);
                    if (offlineGoldEarned > 0) addLogMessage(`- Earned ${Math.floor(offlineGoldEarned).toLocaleString()} gold from jobs.`);
                    if (offlineAdventuresCompletedCount > 0) addLogMessage(`- Completed ${offlineAdventuresCompletedCount} adventure(s), earning ${completedAdventureRewards.toLocaleString()} gold.`);
                    if(offlineGoldEarned <= 0 && offlineAdventuresCompletedCount === 0) addLogMessage(`- No significant progress was made.`);

                } else {
                    // Offline time was too short, no log needed or maybe a specific one
                }
            } // End of 'if (canCalculateOffline)' block

            // --- Set Final State ---
            state.setGold(currentGold); // Set gold (either just loaded or loaded + offline)
            state.setActiveAdventures(currentActiveAdventures); // Set adventures (either loaded or filtered)

            // --- Validate final state ---
            validateAssignments();

            addLogMessage("Game progress loaded.");
            return true; // Indicate successful load (old or new format)
        }
    } catch (error) {
        console.error("Error loading game:", error);
        addLogMessage("Warning: Could not parse saved game data. Starting new game.");
        localStorage.removeItem(state.SAVE_KEY); // Clear potentially corrupted save
    }

    // If try block failed or no save existed
    initializeDefaultState(); // Setup default state
    return false; // Indicate new game start
}


/**
 * Initializes the game state to default values.
 */
export function initializeDefaultState() {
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
    // No log message here, caller should add context (e.g., "New game started")
}

/**
 * Validates loaded assignments against total unit counts.
 */
function validateAssignments() {
    let totalAssigned = {};
    // Sum units assigned to jobs
    for (const jobId in state.assignments) {
        for (const unitId in state.assignments[jobId]) {
            totalAssigned[unitId] = (totalAssigned[unitId] || 0) + state.assignments[jobId][unitId];
        }
    }
    // Sum units assigned to adventures
    state.activeAdventures.forEach(adv => {
        for (const unitId in adv.units) {
            totalAssigned[unitId] = (totalAssigned[unitId] || 0) + adv.units[unitId];
        }
    });

    let corrected = false;
    for (const unitId in state.units) {
        const totalOwned = state.units[unitId].count;
        if ((totalAssigned[unitId] || 0) > totalOwned) {
            console.warn(`Correcting assignments for ${unitId}: ${totalAssigned[unitId]} assigned > ${totalOwned} owned. Resetting assignments for this unit.`);
            corrected = true;
            // Reset job assignments for this unit
            for (const jobId in state.assignments) {
                if (state.assignments[jobId]) state.assignments[jobId][unitId] = 0;
            }
            // Remove unit from active adventures
            const adventuresToKeep = [];
            state.activeAdventures.forEach(adv => {
                if (adv.units && adv.units[unitId]) {
                    console.warn(`Removing ${unitId} (count: ${adv.units[unitId]}) from active adventure ${adv.id} due to count mismatch.`);
                    delete adv.units[unitId];
                }
                adventuresToKeep.push(adv);
            });
            state.setActiveAdventures(adventuresToKeep);
        }
    }
    if (corrected) {
        addLogMessage("Warning: Corrected unit assignments/adventures due to inconsistencies found in loaded data.");
        updateUI(); // Update UI immediately after corrections
    }
}

/**
 * Resets the game state to defaults and clears save data.
 */
export function resetGame() {
    if (window.confirm("Are you sure you want to start a new game? All progress will be lost!")) {
        try {
            localStorage.removeItem(state.SAVE_KEY);
        } catch (error) {
            console.error("Error clearing save data:", error);
            addLogMessage("Warning: Could not clear previous save data.");
        }
        initializeDefaultState(); // Reset in-memory state
        addLogMessage("New game started. Previous save wiped.");
        updateUI(); // Update display
    } else {
        addLogMessage("New game cancelled.");
    }
}