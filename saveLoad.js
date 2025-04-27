import * as state from './state.js';
import { addLogMessage, updateUI } from './ui.js';
import { calculateNextCost } from './calculations.js'; // Needed for cost recalc

// --- Save/Load/Reset Functions ---

// Debounced Save Trigger (moved here as it relates to saving)
export function triggerDebouncedSave() {
    clearTimeout(state.purchaseSaveTimeout);
    state.setPurchaseSaveTimeout(setTimeout(() => {
        // console.log("Debounced save executing..."); // Debug log
        saveGame(false); // Execute the actual save (as auto-save type)
    }, state.DEBOUNCE_SAVE_DELAY_MS));
}


export function saveGame(isManual = false) {
    const saveData = {
        version: 2, // Add a version number for future migrations
        gold: state.gold,
        units: state.units,
        assignments: state.assignments,
        activeAdventures: state.activeAdventures
    };

    try {
        localStorage.setItem(state.SAVE_KEY, JSON.stringify(saveData));
        if (isManual) {
            addLogMessage(`Game Manually Saved.`);
        }
        state.setSaveTimer(0); // Reset periodic timer on ANY save
        // If this save was triggered by the debounce timer, clear the timeout var in state
        if (!isManual && state.purchaseSaveTimeout) {
            state.setPurchaseSaveTimeout(null);
        }
    } catch (error) {
        console.error("Error saving game:", error);
        addLogMessage("Warning: Could not save game progress! Storage might be full or disabled.");
    }
}

export function loadGame() {
    try {
        const savedDataString = localStorage.getItem(state.SAVE_KEY);
        if (savedDataString) {
            const loadedData = JSON.parse(savedDataString);

            // Basic version check (can expand later)
            if (loadedData.version !== 2) {
                 addLogMessage(`Warning: Save data is from an incompatible version (v${loadedData.version || 1}). Starting new game.`);
                 localStorage.removeItem(state.SAVE_KEY);
                 initializeDefaultState();
                 return false;
            }


            state.setGold(loadedData.gold !== undefined ? loadedData.gold : 10);

            // Load Units - Merge with definitions and validate
            const loadedUnits = loadedData.units || {};
            const tempUnits = {};
            Object.keys(state.unitDefinitions).forEach(id => {
                 const definition = state.unitDefinitions[id];
                 tempUnits[id] = loadedUnits[id] || { // Take saved or default structure
                      count: 0,
                      cost: definition.baseCost
                 };
                 // Ensure cost calculation consistency
                 if (tempUnits[id].count > 0) {
                      // Recalculate cost based on count, unless saved cost is higher (e.g., due to future balance changes)
                      const calculatedCost = calculateNextCost(id); // This uses the count from tempUnits[id]
                      tempUnits[id].cost = Math.max(tempUnits[id].cost || definition.baseCost, calculatedCost);
                 } else {
                      tempUnits[id].cost = definition.baseCost; // Reset cost if count is 0
                 }
            });
             state.setUnits(tempUnits);


            // Load Assignments - validating against current definitions
             const loadedAssignments = loadedData.assignments || {};
             const tempAssignments = { camp_tasks: {} }; // Reset and rebuild structure
             for(const jobId in tempAssignments) { // Only 'camp_tasks' exists for now
                 for (const unitId in state.unitDefinitions) {
                      // Validate counts against total owned units
                     const assignedCount = loadedAssignments[jobId]?.[unitId] || 0;
                     const totalOwned = tempUnits[unitId]?.count || 0;
                     tempAssignments[jobId][unitId] = Math.min(assignedCount, totalOwned); // Cap at total owned
                 }
             }
             state.setAssignments(tempAssignments);


            // Load Active Adventures - validate against current time and definitions
            const now = Date.now();
            const validAdventures = (loadedData.activeAdventures || []).filter(adv => {
                // Remove adventures that should have finished long ago (e.g., > 1 day past due) to prevent weird states
                const isExpired = now > (adv.departureTime + adv.duration + 86400 * 1000);
                // Ensure the adventure type still exists
                const typeExists = !!state.adventureDefinitions[adv.type];
                // Ensure units mentioned still exist
                 const unitsExist = Object.keys(adv.units || {}).every(unitId => !!state.unitDefinitions[unitId]);

                if (isExpired || !typeExists || !unitsExist) {
                    console.warn("Removing invalid or expired adventure from loaded save:", adv);
                    return false;
                }
                 // Validate unit counts in adventure against total owned (adjust if needed, though ideally save is consistent)
                 for(const unitId in adv.units) {
                     adv.units[unitId] = Math.min(adv.units[unitId], tempUnits[unitId]?.count || 0);
                 }

                return true;
            });
            state.setActiveAdventures(validAdventures);

            // Validate that assigned units don't exceed total units after loading everything
            validateAssignments();

            addLogMessage("Game progress loaded.");
            return true;
        }
    } catch (error) {
        console.error("Error loading game:", error);
        addLogMessage("Warning: Could not parse saved game data. It might be corrupted. Starting new game.");
        localStorage.removeItem(state.SAVE_KEY);
    }

    // If load failed or no save, initialize defaults
    initializeDefaultState();
    return false;
}

// Initialize game state to default values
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
}

// Function to run after load to ensure assignments don't exceed totals
function validateAssignments() {
    let totalAssigned = {}; // { thief: 5, soldier: 2 }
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
             console.warn(`Correcting assignments for ${unitId}: ${totalAssigned[unitId]} assigned > ${totalOwned} owned. Resetting assignments.`);
             // Simple correction: Reset all assignments for this unit type
             for (const jobId in state.assignments) {
                  state.assignments[jobId][unitId] = 0;
             }
             // Remove this unit from active adventures (simplest fix, though could try pro-rata reduction)
             state.activeAdventures.forEach(adv => {
                 if(adv.units[unitId]) {
                     delete adv.units[unitId];
                     // If adventure now has no units, maybe remove it? Or let it finish with 0 of this type.
                 }
             });
              corrected = true;
         }
     }
      if (corrected) {
         addLogMessage("Warning: Corrected unit assignments due to inconsistencies found in loaded data.");
     }
}


// Reset game state to defaults and clear save
export function resetGame() {
    if (window.confirm("Are you sure you want to start a new game? All progress will be lost!")) {
         try {
             localStorage.removeItem(state.SAVE_KEY);
         } catch (error) {
             console.error("Error clearing save data:", error);
             addLogMessage("Warning: Could not clear previous save data.");
         }
         initializeDefaultState();
         addLogMessage("New game started. Previous save wiped.");
         updateUI(); // Update display immediately
     } else {
         addLogMessage("New game cancelled.");
     }
}