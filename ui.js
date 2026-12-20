import * as state from './state.js';
import * as calculations from './calculations.js';

// --- DOM Elements ---
const goldCountEl = document.getElementById('gold-count');
const gpsCountEl = document.getElementById('gps-count');
const unitListEl = document.getElementById('unit-list');
const jobListEl = document.getElementById('job-list');
const availableAdventuresEl = document.getElementById('available-adventures');
const activeAdventuresEl = document.getElementById('active-adventures');
const logMessagesEl = document.getElementById('log-messages');

// --- Individual UI Update Functions ---

/** Updates the Gold and GPS display */
export function updateResourceDisplay() {
    goldCountEl.textContent = Math.floor(state.gold).toLocaleString();
    const currentGPS = calculations.calculateCurrentGPS();
    gpsCountEl.textContent = currentGPS.toFixed(1);
    updateRecruitButtons();
}

/** Refresh affordability without replacing controls between player actions. */
function updateRecruitButtons() {
    for (const button of document.querySelectorAll('.recruit-button')) {
        const id = button.dataset.unitId;
        const cost = state.units[id]?.cost ?? state.unitDefinitions[id].baseCost;
        const disabled = state.gold < cost;
        if (button.disabled !== disabled) button.disabled = disabled;
    }
}

/** Updates the list of recruitable units showing counts, cost, etc. */
export function updateUnitList() {
    const wasFocusedElement = document.activeElement;
    const focusId = wasFocusedElement?.id;

    unitListEl.innerHTML = '';
    const idleUnits = calculations.getIdleUnits();

    for (const unitId in state.unitDefinitions) {
        const definition = state.unitDefinitions[unitId];
        const unitState = state.units[unitId] || { count: 0, cost: definition.baseCost };
        const unitEl = document.createElement('div');
        unitEl.classList.add('unit');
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
        unitListEl.appendChild(unitEl);
    }
    updateRecruitButtons();

    if (focusId && document.getElementById(focusId)) {
        document.getElementById(focusId)?.focus();
    }
}

/** Updates the display for job assignments (e.g., Camp Tasks). */
export function updateJobList() {
    const wasFocusedElement = document.activeElement;
    const focusData = {
        jobId: wasFocusedElement?.dataset.jobId,
        unitId: wasFocusedElement?.dataset.unitId,
        action: wasFocusedElement?.dataset.action
    };

    jobListEl.innerHTML = '';
    const idleUnits = calculations.getIdleUnits();

    const jobId = 'camp_tasks'; // Only job currently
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

     if (focusData.action && focusData.jobId && focusData.unitId) {
         const buttonId = `${focusData.action}-${focusData.jobId}-${focusData.unitId}-button`;
         document.getElementById(buttonId)?.focus();
     }
}

/** Updates the list of available adventures and unit selection inputs. Recreates inputs. */
export function updateAvailableAdventures() {
    const wasFocusedElement = document.activeElement;
    const focusData = {
        advType: wasFocusedElement?.closest('.adventure-details')?.dataset.adventureTypeId,
        unitId: wasFocusedElement?.dataset.unitId,
        isInput: wasFocusedElement?.tagName === 'INPUT'
    };
    const inputValues = {};
    // Preserve all entered values across redraws, including unfocused inputs.
    document.querySelectorAll('#available-adventures .adventure-unit-select input[type="number"]').forEach(input => {
        inputValues[input.dataset.unitId + '_' + input.closest('.adventure-details')?.dataset.adventureTypeId] = input.value;
    });

    availableAdventuresEl.innerHTML = '<h3>Available</h3>';
    const idleUnits = calculations.getIdleUnits();

    for (const advTypeId in state.adventureDefinitions) {
        const advDef = state.adventureDefinitions[advTypeId];
        const adventureEl = document.createElement('div');
        adventureEl.classList.add('adventure-details');
        adventureEl.dataset.adventureTypeId = advTypeId;

        adventureEl.innerHTML = `
            <h4>${advDef.name}</h4>
            <p>${advDef.description}</p>
            <p>Duration: ${advDef.duration / 1000} seconds</p>
            <div class="adventure-unit-select">
               <p><strong>Select Units to Send (Max Idle):</strong></p>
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

                const valueKey = unitId + '_' + advTypeId;
                const previousValue = inputValues[valueKey] !== undefined ? inputValues[valueKey] : 0;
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

    if (focusData.isInput && focusData.advType && focusData.unitId) {
        const inputId = `adventure-${focusData.advType}-${focusData.unitId}-input`;
        const focusedInput = document.getElementById(inputId);
        focusedInput?.focus();
        // Attempt to restore cursor position (simple approach)
        if (focusedInput) {
            try { focusedInput.selectionStart = focusedInput.selectionEnd = focusedInput.value.length; } catch { /* Number inputs may reject selection. */ }
        }
    }
}

/** Updates the display of currently active adventures, including progress bars. Safe to call frequently. */
export function updateActiveAdventures() {
    activeAdventuresEl.innerHTML = '<h3>In Progress</h3>';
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
                                     .filter(([, count]) => count > 0)
                                     .map(([id, count]) => `${count} ${state.units[id]?.name || id}`)
                                     .join(', ');

            const activeEl = document.createElement('div');
            activeEl.classList.add('active-adventure-display');
            activeEl.innerHTML = `
                <h4>${advDef?.name || adv.type}</h4>
                <p>Units: ${unitSummary || 'None Sent'}</p>
                <p>Reward: ${adv.reward.toLocaleString()} Gold</p>
                <p>Time Remaining: ${Math.ceil(remainingTime / 1000)}s</p>
                <div class="progress-bar">
                    <div class="progress-bar-inner" style="width: ${progressPercent}%"></div>
                </div>
            `;
            activeAdventuresEl.appendChild(activeEl);
        });
    }
}

/**
 * Adds a message to the top of the game log.
 * @param {string} message - The message to display.
 */
export function addLogMessage(message) {
    const logEntry = document.createElement('div');
    logEntry.textContent = `[${new Date().toLocaleTimeString()}] ${message}`; // Add timestamp to log
    logMessagesEl.insertBefore(logEntry, logMessagesEl.firstChild);
    if (logMessagesEl.children.length > 25) { // Keep slightly more log history
        logMessagesEl.removeChild(logMessagesEl.lastChild);
    }
}

/** Main UI Update Function - Call this when major state changes occur. */
export function updateUI() {
    updateResourceDisplay();
    updateUnitList();
    updateJobList();
    updateAvailableAdventures(); // Recreates available adventure inputs
    updateActiveAdventures(); // Recreates active adventure list
}