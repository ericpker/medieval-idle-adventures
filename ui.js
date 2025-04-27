import * as state from './state.js';
import * as calculations from './calculations.js';
// Note: We remove the direct import of actions here,
// as listeners will be attached in game.js which imports actions.

// --- DOM Elements ---
const goldCountEl = document.getElementById('gold-count');
const gpsCountEl = document.getElementById('gps-count');
const unitListEl = document.getElementById('unit-list');
const jobListEl = document.getElementById('job-list');
const availableAdventuresEl = document.getElementById('available-adventures');
const activeAdventuresEl = document.getElementById('active-adventures');
const logMessagesEl = document.getElementById('log-messages');

// --- Individual UI Update Functions ---

export function updateResourceDisplay() {
    goldCountEl.textContent = Math.floor(state.gold).toLocaleString();
    const currentGPS = calculations.calculateCurrentGPS();
    gpsCountEl.textContent = currentGPS.toFixed(1);
}

export function updateUnitList() {
    const wasFocusedElement = document.activeElement; // Store focus
    const focusId = wasFocusedElement?.id; // Store focus ID if exists

    unitListEl.innerHTML = ''; // Clear existing list
    const idleUnits = calculations.getIdleUnits(); // Get current idle count

    for (const unitId in state.unitDefinitions) {
        const definition = state.unitDefinitions[unitId];
        const unitState = state.units[unitId] || { count: 0, cost: definition.baseCost };
        const unitEl = document.createElement('div');
        unitEl.classList.add('unit');
        // Add unique IDs to buttons if needed for focus management
        const recruitButtonId = `recruit-${unitId}-button`;
        unitEl.innerHTML = `
            <div class="unit-info">
                <span class="unit-name">${definition.name}</span>
                <div class="unit-stats">
                    <span>Total: <span class="unit-count">${unitState.count}</span></span>
                    <span>Idle: <span class="unit-idle-count">${idleUnits[unitId] || 0}</span></span>
                    <span>Cost: <span class="unit-cost">${unitState.cost.toLocaleString()}</span> Gold</span>
                </div>
                 <div style="font-size:0.8em; font-style:italic; color:#777;">GPS (Camp Tasks): ${definition.gps.toFixed(1)}</div>
                 <div style="font-size:0.8em; font-style:italic; color:#777;">${definition.description}</div>
            </div>
            <button class="recruit-button" id="${recruitButtonId}" data-unit-id="${unitId}">Recruit</button>
        `;
        const button = unitEl.querySelector('.recruit-button');
        if (state.gold < unitState.cost) {
            button.disabled = true;
        }
        unitListEl.appendChild(unitEl);
    }
    // Try to restore focus if it was on a recreated element
    if (focusId && document.getElementById(focusId)) {
        document.getElementById(focusId)?.focus();
    }
}

export function updateJobList() {
    const wasFocusedElement = document.activeElement;
    const focusData = {
        jobId: wasFocusedElement?.dataset.jobId,
        unitId: wasFocusedElement?.dataset.unitId,
        action: wasFocusedElement?.dataset.action
    };


    jobListEl.innerHTML = ''; // Clear previous
    const idleUnits = calculations.getIdleUnits();

    const jobId = 'camp_tasks'; // Hardcoded for now
    const jobEl = document.createElement('div');
    jobEl.classList.add('job-assignment');
    jobEl.innerHTML = `<h4>Camp Tasks (Provides Passive GPS)</h4>`;

    for (const unitId in state.unitDefinitions) {
         if (state.units[unitId] && state.units[unitId].count > 0) {
            const definition = state.unitDefinitions[unitId];
            const assignedCount = state.assignments[jobId]?.[unitId] || 0;
            const idleCount = idleUnits[unitId] || 0;
            const assignButtonId = `assign-${jobId}-${unitId}-button`;
            const unassignButtonId = `unassign-${jobId}-${unitId}-button`;

            const controlEl = document.createElement('div');
            controlEl.classList.add('assignment-controls');
            controlEl.innerHTML = `
                <span>${definition.name}: ${assignedCount} assigned</span>
                <button id="${assignButtonId}" data-job-id="${jobId}" data-unit-id="${unitId}" data-action="assign" ${idleCount <= 0 ? 'disabled' : ''}>Assign Idle (+)</button>
                <button id="${unassignButtonId}" data-job-id="${jobId}" data-unit-id="${unitId}" data-action="unassign" ${assignedCount <= 0 ? 'disabled' : ''}>Unassign (-)</button>
                <span>(${idleCount} Idle)</span>
            `;
            jobEl.appendChild(controlEl);
         }
    }
    jobListEl.appendChild(jobEl);

     // Try to restore focus
     if (focusData.action && focusData.jobId && focusData.unitId) {
         const buttonId = `${focusData.action}-${focusData.jobId}-${focusData.unitId}-button`;
         document.getElementById(buttonId)?.focus();
     }
}


// --- Adventure UI Updates (Split) ---

export function updateAvailableAdventures() {
    const wasFocusedElement = document.activeElement;
    const focusData = {
        advType: wasFocusedElement?.closest('.adventure-details')?.dataset.adventureTypeId,
        unitId: wasFocusedElement?.dataset.unitId,
        isInput: wasFocusedElement?.tagName === 'INPUT'
    };
    // Store input values to restore them
    const inputValues = {};
    if (focusData.isInput) {
        document.querySelectorAll('.adventure-unit-select input[type="number"]').forEach(input => {
            inputValues[input.dataset.unitId] = input.value;
        });
    }


    availableAdventuresEl.innerHTML = '<h3>Available</h3>'; // Clear previous available
    const idleUnits = calculations.getIdleUnits();

    for (const advTypeId in state.adventureDefinitions) {
        const advDef = state.adventureDefinitions[advTypeId];
        const adventureEl = document.createElement('div');
        adventureEl.classList.add('adventure-details');
        adventureEl.dataset.adventureTypeId = advTypeId; // Store type ID

        adventureEl.innerHTML = `
            <h4>${advDef.name}</h4>
            <p>${advDef.description}</p>
            <p>Duration: ${advDef.duration / 1000} seconds</p>
            <div class="adventure-unit-select">
               <p><strong>Select Units to Send (Max Idle):</strong></p>
                <!-- Unit selection populated below -->
            </div>
            <button class="start-adventure-button" data-adventure-type-id="${advTypeId}">Start Adventure</button>
        `;

        const unitSelectEl = adventureEl.querySelector('.adventure-unit-select');
        let canSendAny = false;
        let hasAnyUnitsForThis = false;

        for (const unitId in state.unitDefinitions) {
            if (state.units[unitId] && state.units[unitId].count > 0) {
                hasAnyUnitsForThis = true;
                const definition = state.unitDefinitions[unitId];
                const idleCount = idleUnits[unitId] || 0;
                if(idleCount > 0) canSendAny = true;
                const inputId = `adventure-${advTypeId}-${unitId}-input`;

                // Restore value if possible
                const previousValue = inputValues[unitId] !== undefined ? inputValues[unitId] : 0;
                 // Ensure restored value doesn't exceed current idle count
                const valueToSet = Math.min(previousValue, idleCount);


                const unitInputEl = document.createElement('div');
                unitInputEl.innerHTML = `
                    <span>${definition.name} (Idle: ${idleCount}):</span>
                    <input type="number" id="${inputId}" min="0" max="${idleCount}" value="${valueToSet}" data-unit-id="${unitId}" style="width: 50px;" />
                `;
                unitSelectEl.appendChild(unitInputEl);
            }
        }
         if (!hasAnyUnitsForThis) {
             unitSelectEl.innerHTML += `<p><i>Recruit some units first!</i></p>`;
         }

        const startButton = adventureEl.querySelector('.start-adventure-button');
        if (!canSendAny) {
            startButton.disabled = true;
        }
        availableAdventuresEl.appendChild(adventureEl);
    }

    // Try to restore focus
    if (focusData.isInput && focusData.advType && focusData.unitId) {
        const inputId = `adventure-${focusData.advType}-${focusData.unitId}-input`;
        document.getElementById(inputId)?.focus();
         // Restore cursor position if possible (more complex, often omitted)
    }
}

export function updateActiveAdventures() {
    // This function only updates the active list, safe to call often
    activeAdventuresEl.innerHTML = '<h3>In Progress</h3>'; // Clear previous active
    const now = Date.now();

    if (state.activeAdventures.length === 0) {
         activeAdventuresEl.innerHTML += '<p>No adventures currently in progress.</p>';
    } else {
        state.activeAdventures.forEach(adv => {
            const advDef = state.adventureDefinitions[adv.type];
            const elapsedTime = now - adv.departureTime;
            const remainingTime = Math.max(0, adv.duration - elapsedTime);
            const progressPercent = Math.min(100, (elapsedTime / adv.duration) * 100);

            const unitSummary = Object.entries(adv.units)
                                     .filter(([id, count]) => count > 0) // Don't list units with 0 count
                                     .map(([id, count]) => `${count} ${state.units[id]?.name || id}`)
                                     .join(', ');

            const activeEl = document.createElement('div');
            activeEl.classList.add('active-adventure-display');
            activeEl.innerHTML = `
                <h4>${advDef?.name || adv.type}</h4>
                <p>Units: ${unitSummary || 'None Sent'}</p>
                <p>Reward: ${adv.reward} Gold</p>
                <p>Time Remaining: ${Math.ceil(remainingTime / 1000)}s</p>
                <div class="progress-bar">
                    <div class="progress-bar-inner" style="width: ${progressPercent}%"></div>
                </div>
            `;
            activeAdventuresEl.appendChild(activeEl);
        });
    }
}

// --- Utility ---

export function addLogMessage(message) {
    const logEntry = document.createElement('div');
    logEntry.textContent = message;
    logMessagesEl.insertBefore(logEntry, logMessagesEl.firstChild);
    if (logMessagesEl.children.length > 20) {
        logMessagesEl.removeChild(logMessagesEl.lastChild);
    }
}

// --- Main UI Update Function ---
// This function is now called less frequently (e.g., after actions)
// It ensures the entire UI reflects the latest state, but might recreate elements.
export function updateUI() {
    console.log("Running Full UI Update"); // Add log to see when it runs
    updateResourceDisplay();
    updateUnitList();
    updateJobList();
    updateAvailableAdventures(); // Recreates available adventure inputs
    updateActiveAdventures(); // Recreates active adventure list
}