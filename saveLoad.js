import * as state from './state.js';
import { isCompleteCrew } from './jobs.js';
import { addLogMessage, updateResourceDisplay, updateUI } from './ui.js';
import { calculateCurrentGPS, calculateNextCost, resetIncomeClock, settleCampIncome } from './calculations.js';

const SAVE_VERSION = 3;

// Only a successful load or a confirmed reset may unlock writes after a read error.
let saveBlocked = false;
const storageWarning = "Could not load your save. Saving is disabled to protect it. Reload with storage access and a compatible game version to retry, or choose New Game to erase it.";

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
 * Saves the current game state to localStorage.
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
    // Older v3 clients reject unknown IDs, even if the player never hired them.
    const units = { ...state.units };
    const camp = { ...state.assignments.camp_tasks };
    for (const [id, definition] of Object.entries(state.unitDefinitions)) {
        if (definition.advanced && !units[id]?.count) {
            delete units[id];
            delete camp[id];
        }
    }
    const saveData = {
        version: SAVE_VERSION,
        gold: state.gold,
        units,
        assignments: { ...state.assignments, camp_tasks: camp },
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

function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonnegativeInteger(value) {
    return Number.isSafeInteger(value) && value >= 0;
}

// Validate the entire roster before completed adventures are removed or paid.
function parseSave(raw) {
    const data = JSON.parse(raw);
    if (!isRecord(data)) throw new Error("Invalid save data.");
    const { version = 1, gold, lastSaveTime, units, assignments = {}, activeAdventures = [] } = data;
    if (![1, 2, SAVE_VERSION].includes(version)) throw new Error("Unsupported save version.");
    if (!Number.isFinite(gold) || gold < 0 || (version === SAVE_VERSION && !isNonnegativeInteger(lastSaveTime))) {
        throw new Error("Invalid gold or save time.");
    }
    if (!isRecord(units) || !isRecord(assignments) || !Array.isArray(activeAdventures)) {
        throw new Error("Invalid saved roster.");
    }

    const { camp_tasks: camp = {} } = assignments;
    if (!isRecord(camp) || Object.keys(units).some(id => !Object.hasOwn(state.unitDefinitions, id))) {
        throw new Error("Invalid camp or unknown unit.");
    }
    const remaining = {};
    for (const id of Object.keys(state.unitDefinitions)) {
        const unit = units[id] === undefined ? { count: 0 } : units[id];
        if (!isRecord(unit) || !isNonnegativeInteger(unit.count)) throw new Error("Invalid unit count.");
        const price = calculateNextCost(id, unit.count);
        const { cost = price } = unit;
        if (!Number.isFinite(price) || !Number.isFinite(cost) || cost < 0) {
            throw new Error("Invalid recruitment cost.");
        }
        unit.cost = unit.count > 0 ? Math.max(cost, price) : price;
        units[id] = unit;
        remaining[id] = unit.count;
        if (camp[id] === undefined) camp[id] = 0;
    }

    function reserve(group) {
        for (const [id, count] of Object.entries(group)) {
            if (!Object.hasOwn(remaining, id) || !isNonnegativeInteger(count) || count > remaining[id]) {
                throw new Error("Invalid unit assignment.");
            }
            remaining[id] -= count;
        }
    }
    reserve(camp);
    for (const [jobId, crew] of Object.entries(assignments)) {
        if (jobId === 'camp_tasks') continue;
        if (!isCompleteCrew(jobId, crew)) throw new Error("Unknown job or invalid crew.");
        reserve(crew);
    }
    for (const adventure of activeAdventures) {
        if (!isRecord(adventure) || typeof adventure.type !== 'string' ||
            !Object.hasOwn(state.adventureDefinitions, adventure.type) ||
            !isNonnegativeInteger(adventure.departureTime) ||
            !Number.isSafeInteger(adventure.duration) || adventure.duration <= 0 ||
            !isNonnegativeInteger(adventure.reward) || !isRecord(adventure.units) ||
            !Object.values(adventure.units).some(count => count > 0)) {
            throw new Error("Invalid saved adventure.");
        }
        reserve(adventure.units);
    }
    assignments.camp_tasks = camp;
    return { version, gold, lastSaveTime, units, assignments, activeAdventures };
}

/**
 * Loads the game state from localStorage, handles backward compatibility,
 * calculates offline progress for the current format, and initializes the game state.
 * @returns {boolean} - True if a save was loaded, false otherwise (new game started).
 */
export function loadGame() {
    try {
        const savedDataString = localStorage.getItem(state.SAVE_KEY);
        if (savedDataString !== null) {
            const loadedData = parseSave(savedDataString);
            const { version, lastSaveTime } = loadedData;
            const canCalculateOffline = version === SAVE_VERSION;
            if (!canCalculateOffline) {
                addLogMessage(`Loading older save format (v${version}). Offline progress skipped this time.`);
            }

            let currentGold = loadedData.gold;
            let currentActiveAdventures = loadedData.activeAdventures;
            state.setUnits(loadedData.units);
            state.setAssignments(loadedData.assignments);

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