import * as state from './state.js';
import * as ui from './ui.js';
import * as calculations from './calculations.js';
import * as actions from './actions.js';
import * as saveLoad from './saveLoad.js';

/** Main Game Loop */
function gameTick() {
    const now = Date.now();
    let requiresFullUpdate = false;

    calculations.settleCampIncome(now);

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
        completedAdventures.forEach(adv => {
            state.setGold(state.gold + adv.reward);
            const unitSummary = Object.entries(adv.units)
                                     .filter(([, count]) => count > 0)
                                     .map(([id, count]) => `${count} ${state.unitDefinitions[id].name}`)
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
    window.addEventListener('beforeunload', () => {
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
    if (availableAdventures) {
        availableAdventures.addEventListener('input', event => {
            if (event.target.matches('.adventure-unit-select input')) {
                ui.updateSelection(event.target.closest('.adventure-details'));
            }
        });
        availableAdventures.addEventListener('click', handleStartAdventureClick);
    } else console.error("Available adventures area not found for listener.");
}

// --- Event Handler Functions (for delegation) ---

function handleRecruitClick(event) {
    if (!event.target.matches('.recruit-button')) return;
    const { unitId, action } = event.target.dataset;
    if (action === 'buy-all') actions.recruitAll(unitId);
    else actions.recruitUnit(unitId);
    ui.updateUI();
}

function handleJobAssignClick(event) {
    if (!event.target.matches('.assignment-controls button')) return;
    const { jobId, unitId, action } = event.target.dataset;
    switch (action) {
        case 'assign': actions.assignUnitToJob(unitId, jobId); break;
        case 'unassign': actions.unassignUnitFromJob(unitId, jobId); break;
        case 'assign-all': actions.assignAllToCamp(); break;
        case 'unassign-all': actions.unassignAllFromCamp(); break;
        case 'staff': actions.staffJob(jobId); break;
        case 'release': actions.releaseJob(jobId); break;
        default: return;
    }
    ui.updateUI();
}

function handleStartAdventureClick(event) {
    if (event.target.dataset.action === 'max') {
        const input = document.getElementById(event.target.dataset.inputId);
        input.value = input.value === input.max ? '0' : input.max;
        ui.updateSelection(event.target.closest('.adventure-details'));
        return;
    }
    if (!event.target.matches('.start-adventure-button, .send-all-button')) return;
    event.preventDefault();
    const card = event.target.closest('.adventure-details');
    const inputs = card.querySelectorAll('.adventure-unit-select input[type="number"]');
    const sendAll = event.target.dataset.action === 'send-all';
    const adventureId = sendAll ? card.dataset.adventureTypeId : event.target.dataset.adventureTypeId;
    const units = sendAll ? calculations.getIdleUnits() : ui.selectedUnits(inputs);
    if (!sendAll && Object.keys(units).length === 0) {
        ui.addLogMessage("Please select at least one unit to send.");
        return;
    }
    if (actions.startAdventure(adventureId, units)) {
        inputs.forEach(input => { input.value = '0'; });
        ui.updateUI();
    }
}

/** Initializes the game */
function initGame() {
    console.log("Initializing Medieval Idle Adventures...");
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