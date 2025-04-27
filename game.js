import * as state from './state.js';
import * as ui from './ui.js';
import * as calculations from './calculations.js';
import * as actions from './actions.js';
import * as saveLoad from './saveLoad.js';

/** Main Game Loop */
function gameTick() {
    const now = Date.now();
    let requiresFullUpdate = false;

    // Calculate and Add Passive Gold from Jobs
    let goldFromJobs = calculations.calculateCurrentGPS();
    state.setGold(state.gold + goldFromJobs);

    // Check for Finished Adventures
    const completedAdventures = [];
    const remainingAdventures = [];
    state.activeAdventures.forEach(adv => {
        if (now >= adv.departureTime + adv.duration) {
            completedAdventures.push(adv);
            requiresFullUpdate = true;
        } else {
            remainingAdventures.push(adv);
        }
    });
    if (requiresFullUpdate) { // Only update state array if needed
        state.setActiveAdventures(remainingAdventures);
    }

    // Process Completed Adventures
    if (completedAdventures.length > 0) {
        let totalReward = 0;
        completedAdventures.forEach(adv => {
            state.setGold(state.gold + adv.reward);
            totalReward += adv.reward;
            const unitSummary = Object.entries(adv.units)
                                     .filter(([id, count]) => count > 0)
                                     .map(([id, count]) => `${count} ${state.units[id]?.name || id}`)
                                     .join(', ');
            const advName = state.adventureDefinitions[adv.type]?.name || adv.type;
             ui.addLogMessage(`Adventure "${advName}" completed! Units (${unitSummary || 'None'}) returned with ${adv.reward.toLocaleString()} gold.`);
        });
        saveLoad.triggerDebouncedSave();
        // requiresFullUpdate is already true
    }

    // Periodic Auto-Save Logic
    if (state.purchaseSaveTimeout === null) {
        state.setSaveTimer(state.saveTimer + 1);
    }
    if (state.saveTimer >= state.SAVE_INTERVAL_SECONDS && state.purchaseSaveTimeout === null) {
        saveLoad.saveGame(false);
    }

    // Update the UI
    if (requiresFullUpdate) {
        ui.updateUI(); // Full update needed
    } else {
        // Partial update for performance
        ui.updateResourceDisplay();
        ui.updateActiveAdventures();
    }
}

/** Attach static listeners and initial delegated listeners */
function attachListeners() {
    const saveButton = document.getElementById('save-button');
    const newGameButton = document.getElementById('new-game-button');

    // Static Buttons
    saveButton.addEventListener('click', () => {
        clearTimeout(state.purchaseSaveTimeout);
        state.setPurchaseSaveTimeout(null);
        saveLoad.saveGame(true);
    });
    newGameButton.addEventListener('click', saveLoad.resetGame);

    // Save on Close Attempt
    window.addEventListener('beforeunload', (event) => {
        try { saveLoad.saveGame(false); }
        catch(e) { console.error("Error during beforeunload save attempt:", e); }
    });

    // Delegated Listeners (Attached once to parent elements)
    const recruitmentArea = document.querySelector('.recruitment-area');
    if (recruitmentArea) recruitmentArea.addEventListener('click', handleRecruitClick);
    else console.error("Recruitment area not found for listener.");

    const jobList = document.getElementById('job-list');
    if (jobList) jobList.addEventListener('click', handleJobAssignClick);
    else console.error("Job list not found for listener.");

    const availableAdventures = document.getElementById('available-adventures');
    if (availableAdventures) availableAdventures.addEventListener('click', handleStartAdventureClick);
    else console.error("Available adventures area not found for listener.");
}

// --- Event Handler Functions (for delegation) ---

function handleRecruitClick(event) {
     if (event.target.matches('.recruit-button')) {
         const unitId = event.target.dataset.unitId;
         actions.recruitUnit(unitId);
         ui.updateUI(); // Update UI after action
     }
}

function handleJobAssignClick(event) {
     if (event.target.matches('.assignment-controls button')) {
         const { jobId, unitId, action } = event.target.dataset;
         if (action === 'assign') {
             actions.assignUnitToJob(unitId, jobId, 1);
         } else if (action === 'unassign') {
             actions.unassignUnitFromJob(unitId, jobId, 1);
         }
         ui.updateUI(); // Update UI after action
     }
}

function handleStartAdventureClick(event) {
     if (event.target.matches('.start-adventure-button')) {
          event.preventDefault();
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
              actions.startAdventure(adventureTypeId, unitsToSend);
              ui.updateUI(); // Update UI after action (will reset inputs)
          } else {
              ui.addLogMessage("Please select at least one unit to send.");
          }
     }
}

/** Initializes the game */
function initGame() {
    console.log("Initializing Medieval Idle Adventures v0.4..."); // Add version to log
    attachListeners(); // Attach static and delegated listeners

    if (!saveLoad.loadGame()) {
         // initializeDefaultState called within loadGame on failure
         ui.addLogMessage("Welcome! Starting a new adventure.");
    }

    ui.updateUI(); // Perform initial render based on loaded/default state
    setInterval(gameTick, 1000); // Start the main game loop
    ui.addLogMessage("Game initialized and running.");
}

// --- Start ---
document.addEventListener('DOMContentLoaded', initGame);