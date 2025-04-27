import * as state from './state.js';
import * as ui from './ui.js';
import * as calculations from './calculations.js';
import * as actions from './actions.js'; // Keep the import
import * as saveLoad from './saveLoad.js';

// --- Main Game Loop ---
function gameTick() {
    const now = Date.now();
    let requiresFullUpdate = false; // Flag to trigger full UI refresh only when necessary

    // 1. Calculate and Add Passive Gold from Jobs
    let goldFromJobs = calculations.calculateCurrentGPS();
    state.setGold(state.gold + goldFromJobs);

    // 2. Check for Finished Adventures
    const completedAdventures = [];
    const remainingAdventures = [];
    state.activeAdventures.forEach(adv => {
        if (now >= adv.departureTime + adv.duration) {
            completedAdventures.push(adv);
            requiresFullUpdate = true; // Need to update lists when an adventure completes
        } else {
            remainingAdventures.push(adv);
        }
    });
    if (requiresFullUpdate) {
        state.setActiveAdventures(remainingAdventures);
    }

    // 3. Process Completed Adventures
    if (completedAdventures.length > 0) {
        let totalReward = 0;
        completedAdventures.forEach(adv => {
            state.setGold(state.gold + adv.reward); // Add reward
            totalReward += adv.reward;
            const unitSummary = Object.entries(adv.units)
                                     .filter(([id, count]) => count > 0)
                                     .map(([id, count]) => `${count} ${state.units[id]?.name || id}`)
                                     .join(', ');
            const advName = state.adventureDefinitions[adv.type]?.name || adv.type;
             ui.addLogMessage(`Adventure "${advName}" completed! Units (${unitSummary || 'None'}) returned with ${adv.reward} gold.`);
        });
        saveLoad.triggerDebouncedSave();
        // requiresFullUpdate is already true here
    }

    // 4. Periodic Auto-Save Logic
    if (state.purchaseSaveTimeout === null) {
        state.setSaveTimer(state.saveTimer + 1);
    }
    if (state.saveTimer >= state.SAVE_INTERVAL_SECONDS && state.purchaseSaveTimeout === null) {
        saveLoad.saveGame(false);
    }

    // 5. Update the UI
    if (requiresFullUpdate) {
        // An adventure finished, unit counts/assignments might have changed
        ui.updateUI(); // Run the full update
        // No need to call attachDynamicListeners here, event delegation handles it
    } else {
        // Just update frequently changing parts
        ui.updateResourceDisplay();
        ui.updateActiveAdventures(); // Only update progress bars and time remaining
    }
}


// --- Event Listener Setup ---
function attachStaticListeners() {
    const saveButton = document.getElementById('save-button');
    const newGameButton = document.getElementById('new-game-button');

    saveButton.addEventListener('click', () => {
        clearTimeout(state.purchaseSaveTimeout);
        state.setPurchaseSaveTimeout(null);
        saveLoad.saveGame(true); // true for manual save
    });

    newGameButton.addEventListener('click', saveLoad.resetGame);

    window.addEventListener('beforeunload', (event) => {
        try {
             saveLoad.saveGame(false); // Attempt synchronous save
        } catch(e) { console.error("Error during beforeunload save attempt:", e); }
    });

    // Attach delegated listeners ONCE on initialization
    attachDelegatedListeners();
}

// Attach listeners to parent elements using event delegation
function attachDelegatedListeners() {
    console.log("Attaching delegated listeners...");

    // Recruitment Listener (on the container)
    const recruitmentArea = document.querySelector('.recruitment-area');
    if (recruitmentArea) {
        // Check if listener already exists (simple flag approach)
        if (!recruitmentArea.dataset.listenerAttached) {
            recruitmentArea.addEventListener('click', handleRecruitClick);
            recruitmentArea.dataset.listenerAttached = 'true';
        }
    } else {
        console.error("Recruitment area not found for listener.");
    }

    // Job Assignment Listeners (on the container)
    const jobList = document.getElementById('job-list');
     if (jobList) {
         if (!jobList.dataset.listenerAttached) {
             jobList.addEventListener('click', handleJobAssignClick);
             jobList.dataset.listenerAttached = 'true';
         }
     } else {
        console.error("Job list not found for listener.");
    }


    // Start Adventure Listeners (on the container)
    const availableAdventures = document.getElementById('available-adventures');
     if (availableAdventures) {
         if (!availableAdventures.dataset.listenerAttached) {
            availableAdventures.addEventListener('click', handleStartAdventureClick);
            availableAdventures.dataset.listenerAttached = 'true';
         }
     } else {
        console.error("Available adventures area not found for listener.");
    }
}

// --- Event Handler Functions (for delegation) ---

function handleRecruitClick(event) {
     if (event.target.matches('.recruit-button')) {
         const unitId = event.target.dataset.unitId;
         // Call the ORIGINAL action function
         actions.recruitUnit(unitId);
         // THEN trigger UI update
         ui.updateUI();
         // No need to re-attach listeners with delegation
     }
}

function handleJobAssignClick(event) {
     if (event.target.matches('.assignment-controls button')) {
         const { jobId, unitId, action } = event.target.dataset;
         if (action === 'assign') {
             // Call the ORIGINAL action function
             actions.assignUnitToJob(unitId, jobId, 1);
         } else if (action === 'unassign') {
              // Call the ORIGINAL action function
             actions.unassignUnitFromJob(unitId, jobId, 1);
         }
         // THEN trigger UI update
         ui.updateUI();
         // No need to re-attach listeners with delegation
     }
}

function handleStartAdventureClick(event) {
     if (event.target.matches('.start-adventure-button')) {
          event.preventDefault(); // Prevent default button action
          const adventureTypeId = event.target.dataset.adventureTypeId;
          const adventureDiv = event.target.closest('.adventure-details');
          const inputs = adventureDiv.querySelectorAll('.adventure-unit-select input[type="number"]');
          const unitsToSend = {};
          let totalUnitsSelected = 0;
          inputs.forEach(input => {
              const count = parseInt(input.value, 10);
              if (!isNaN(count) && count > 0) {
                  const maxAllowed = parseInt(input.getAttribute('max') || '0', 10);
                  const finalCount = Math.min(count, maxAllowed);
                  if (finalCount > 0) {
                       unitsToSend[input.dataset.unitId] = finalCount;
                       totalUnitsSelected += finalCount;
                  }
              }
          });

          if (totalUnitsSelected > 0) {
               // Call the ORIGINAL action function
              actions.startAdventure(adventureTypeId, unitsToSend);
              // THEN trigger UI update
              ui.updateUI();
               // UI update will reset inputs now
          } else {
              ui.addLogMessage("Please select at least one unit to send.");
          }
     }
}


// --- Initialization ---
function initGame() {
    console.log("Initializing Medieval Idle Adventures...");
    attachStaticListeners(); // Attaches static AND delegated listeners now

    if (!saveLoad.loadGame()) {
         ui.addLogMessage("Welcome! Starting a new adventure.");
    }

    // Initial Full Render
    ui.updateUI();

    // Event listeners are attached ONCE via attachStaticListeners/attachDelegatedListeners

    setInterval(gameTick, 1000); // Start the main game loop
    ui.addLogMessage("Game initialized and running.");
}

// REMOVE the wrapActionsWithUIUpdate function entirely
// function wrapActionsWithUIUpdate() { /* ... REMOVED ... */ }


// Start the game once the DOM is ready
document.addEventListener('DOMContentLoaded', initGame);