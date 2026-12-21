import * as state from './state.js';
import * as calculations from './calculations.js';
import { jobDefinitions } from './jobs.js';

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
        const bulk = button.dataset.action === 'buy-all';
        const { count, cost } = calculations.recruitmentQuote(id, bulk ? Infinity : 1);
        if (button.disabled !== !count) button.disabled = !count;
        if (bulk) {
            const label = count ? `Buy all (${count})\n${cost.toLocaleString()} gold` : 'Buy all';
            if (button.textContent !== label) button.textContent = label;
        }
    }
}

// Keep later options within reach without pushing the original controls down the page.
function moreOptions(id, label) {
    const details = document.createElement('details');
    details.id = id;
    details.open = document.getElementById(id)?.open ?? false;
    details.innerHTML = `<summary>${label}</summary>`;
    return details;
}

/** Updates the list of recruitable units showing counts, cost, etc. */
export function updateUnitList() {
    const wasFocusedElement = document.activeElement;
    const focusId = wasFocusedElement?.id;

    const more = moreOptions('more-recruits', 'More recruits · Ranger, Healer and Knight');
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
            <div class="recruit-actions" role="group" aria-label="${definition.name} recruitment">
                <button class="recruit-button" id="${recruitButtonId}" data-unit-id="${unitId}">Recruit</button>
                <button class="recruit-button" id="buy-all-${unitId}-button" data-unit-id="${unitId}" data-action="buy-all">Buy all</button>
            </div>
        `;
        (definition.advanced ? more : unitListEl).appendChild(unitEl);
    }
    unitListEl.appendChild(more);
    updateRecruitButtons();

    if (focusId && document.getElementById(focusId)) {
        document.getElementById(focusId)?.focus();
    }
}

/** Updates the display for job assignments (e.g., Camp Tasks). */
export function updateJobList() {
    const focusId = document.activeElement?.dataset.jobId && document.activeElement.id;

    jobListEl.innerHTML = '';
    const idleUnits = calculations.getIdleUnits();

    const jobId = 'camp_tasks';
    const jobEl = document.createElement('div');
    jobEl.classList.add('job-assignment');
    const idleTotal = totalUnits(idleUnits);
    const assignedTotal = totalUnits(state.assignments[jobId]);
    jobEl.innerHTML = `
        <h4>Camp Tasks (Provides Passive GPS)</h4>
        <div class="assignment-controls camp-actions">
            <button id="assign-all-camp-button" data-job-id="${jobId}" data-action="assign-all"
                ${idleTotal ? '' : 'disabled'}>Assign all idle (${idleTotal})</button>
            <button id="unassign-all-camp-button" data-job-id="${jobId}" data-action="unassign-all"
                ${assignedTotal ? '' : 'disabled'}>Unassign all (${assignedTotal})</button>
        </div>
    `;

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

    for (const [id, job] of Object.entries(jobDefinitions)) {
        const crew = Object.entries(job.crew)
            .map(([unitId, count]) => `${count} × ${state.unitDefinitions[unitId].name}`).join(' + ');
        const active = Boolean(state.assignments[id]);
        const action = active ? 'release' : 'staff';
        const row = document.createElement('div');
        row.classList.add('job-assignment', 'crew-job');
        row.innerHTML = `
            <div>
                <h4>${job.name} · ${job.gps} gold/s</h4>
                <span>${active ? 'Working' : 'Needs idle crew'} · ${crew}</span>
            </div>
            <div class="assignment-controls">
                <button id="${action}-${id}" data-job-id="${id}" data-action="${action}"
                    aria-label="${active ? 'Release' : 'Staff'} ${job.name} crew"
                    ${active || calculations.canStaffJob(id, idleUnits) ? '' : 'disabled'}>${active ? 'Release crew' : 'Staff crew'}</button>
            </div>`;
        jobListEl.appendChild(row);
    }

    if (focusId) document.getElementById(focusId)?.focus();
}

function totalUnits(units) {
    return Object.values(units).reduce((sum, count) => sum + count, 0);
}

// Use the same bounded selection for the visible quote and the actual departure.
export function selectedUnits(inputs) {
    const selected = {};
    for (const input of inputs) {
        const count = Math.min(Math.floor(Number(input.value)), Number(input.getAttribute('max')));
        if (count > 0) selected[input.dataset.unitId] = count;
    }
    return selected;
}

export function updateSelection(card) {
    const adventure = state.adventureDefinitions[card.dataset.adventureTypeId];
    const inputs = card.querySelectorAll('.adventure-unit-select input[type="number"]');
    const selected = selectedUnits(inputs);
    const reward = totalUnits(selected) ? adventure.calculateReward(selected) : 0;
    card.querySelector('.selected-reward').textContent = `Selected · ${reward.toLocaleString()} gold`;
    for (const input of inputs) {
        const button = input.parentElement.querySelector('.max-unit-button');
        button.textContent = input.max !== '0' && input.value === input.max ? 'Clear' : 'Max';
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

    const more = moreOptions('more-adventures', 'Longer adventures · 5, 15 and 60 minutes');
    availableAdventuresEl.innerHTML = '<h3>Available</h3>';
    const idleUnits = calculations.getIdleUnits();

    const idleTotal = totalUnits(idleUnits);
    for (const advTypeId in state.adventureDefinitions) {
        const advDef = state.adventureDefinitions[advTypeId];
        const adventureEl = document.createElement('div');
        adventureEl.classList.add('adventure-details');
        adventureEl.dataset.adventureTypeId = advTypeId;

        adventureEl.innerHTML = `
            <h4>${advDef.name}</h4>
            <p>${advDef.description}</p>
            <p>Duration: ${advDef.advanced ? `${advDef.duration / 60000} minutes` : `${advDef.duration / 1000} seconds`}</p>
            <div class="adventure-unit-select">
               <p><strong>Select Units to Send (Max Idle):</strong></p>
            </div>
            <div class="reward-preview">
                <span class="selected-reward" id="selected-${advTypeId}" aria-live="polite"></span>
                <span>All idle · ${idleTotal ? advDef.calculateReward(idleUnits).toLocaleString() : 0} gold</span>
            </div>
            <div class="adventure-actions" role="group" aria-label="${advDef.name}">
                <button class="start-adventure-button" data-adventure-type-id="${advTypeId}"
                    ${idleTotal ? '' : 'disabled'}>Start Adventure</button>
                <button class="send-all-button" id="send-all-${advTypeId}-button" data-action="send-all"
                    ${idleTotal ? '' : 'disabled'}>Send all idle (${idleTotal})</button>
            </div>
        `;

        const unitSelectEl = adventureEl.querySelector('.adventure-unit-select');
        let hasAnyUnitsForThis = false;

        for (const unitId in state.unitDefinitions) {
            if (state.units[unitId] && state.units[unitId].count > 0) {
                hasAnyUnitsForThis = true;
                const definition = state.unitDefinitions[unitId];
                const idleCount = idleUnits[unitId] || 0;
                const inputId = `adventure-${advTypeId}-${unitId}-input`;

                const valueKey = unitId + '_' + advTypeId;
                const previousValue = inputValues[valueKey] !== undefined ? inputValues[valueKey] : 0;
                const valueToSet = Math.min(previousValue, idleCount);

                const unitInputEl = document.createElement('div');
                unitInputEl.innerHTML = `
                    <label id="${inputId}-label" for="${inputId}">${definition.name} (Idle: ${idleCount})</label>
                    <input type="number" inputmode="numeric" id="${inputId}" min="0" max="${idleCount}" value="${valueToSet}" data-unit-id="${unitId}" />
                    <button class="max-unit-button" id="max-${advTypeId}-${unitId}" data-action="max"
                        data-input-id="${inputId}" aria-describedby="${inputId}-label" ${idleCount ? '' : 'disabled'}>Max</button>
                `;
                unitSelectEl.appendChild(unitInputEl);
            }
        }
         if (!hasAnyUnitsForThis) {
             unitSelectEl.innerHTML += `<p><i>Recruit some units first!</i></p>`;
         }

        updateSelection(adventureEl);
        (advDef.advanced ? more : availableAdventuresEl).appendChild(adventureEl);
    }
    availableAdventuresEl.appendChild(more);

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
                                     .map(([id, count]) => `${count} ${state.unitDefinitions[id].name}`)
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