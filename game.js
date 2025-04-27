document.addEventListener('DOMContentLoaded', () => {
    // --- Game State ---
    let gold = 10;
    let totalGPS = 0;
    const SAVE_KEY = 'medievalIdleSaveData';
    let saveTimer = 0; // Timer for periodic auto-save
    const SAVE_INTERVAL_SECONDS = 10; // Increased periodic interval slightly (e.g., 10s)

    // --- Debounce Save Logic ---
    let purchaseSaveTimeout = null; // Stores the timeout ID for debouncing
    const DEBOUNCE_SAVE_DELAY_MS = 2000; // Save 2 seconds after the last purchase

    const unitDefinitions = {
        'thief': { name: 'Thief', baseCost: 10, gps: 0.5, description: 'Nimble fingers bring back small coin.' },
        'soldier': { name: 'Soldier', baseCost: 50, gps: 3, description: 'Protects caravans, earning a steady wage.' },
        'mage': { name: 'Mage', baseCost: 250, gps: 15, description: 'Conjures valuables from arcane quests.' }
    };

    let units = {};

    // --- DOM Elements ---
    const goldCountEl = document.getElementById('gold-count');
    const gpsCountEl = document.getElementById('gps-count');
    const unitListEl = document.getElementById('unit-list');
    const logMessagesEl = document.getElementById('log-messages');
    const saveButton = document.getElementById('save-button');
    const newGameButton = document.getElementById('new-game-button');

    // --- Game Logic Functions ---

    function calculateNextCost(unitId) { /* ... (no changes needed) ... */
        const definition = unitDefinitions[unitId];
        const unit = units[unitId];
        if (!definition || !unit) return 0;
        return Math.ceil(definition.baseCost * Math.pow(1.15, Math.max(0, unit.count)));
    }

    function calculateTotalGPS() { /* ... (no changes needed) ... */
        totalGPS = Object.keys(units).reduce((sum, unitId) => {
            const unit = units[unitId];
            const definition = unitDefinitions[unitId];
            return sum + (unit && definition ? (unit.count * definition.gps) : 0);
        }, 0);
    }

    function addLogMessage(message) { /* ... (no changes needed) ... */
        const logEntry = document.createElement('div');
        logEntry.textContent = message;
        logMessagesEl.insertBefore(logEntry, logMessagesEl.firstChild);
        if (logMessagesEl.children.length > 15) {
            logMessagesEl.removeChild(logMessagesEl.lastChild);
        }
    }

    // --- NEW: Debounced Save Trigger ---
    function triggerDebouncedSave() {
        // Clear any existing timer to reset the delay
        clearTimeout(purchaseSaveTimeout);
        // Start a new timer
        purchaseSaveTimeout = setTimeout(() => {
            // console.log("Debounced save executing..."); // Optional debug log
            saveGame(false); // Execute the actual save (as auto-save type)
        }, DEBOUNCE_SAVE_DELAY_MS);
    }

    function recruitUnit(unitId) {
        const unit = units[unitId];
        const definition = unitDefinitions[unitId];
        if (!unit || !definition) return;

        if (gold >= unit.cost) {
            gold -= unit.cost;
            unit.count++;
            unit.cost = calculateNextCost(unitId);
            calculateTotalGPS();
            addLogMessage(`Recruited a ${definition.name}!`);
            updateUI();
            // --- CHANGE HERE: Instead of saving immediately, trigger the debounced save ---
            triggerDebouncedSave();
            // --- END CHANGE ---
        } else {
            addLogMessage(`Not enough gold for a ${definition.name}.`);
        }
    }

    // --- Save/Load/Reset Functions ---

    function saveGame(isManual = false) {
        const saveData = { /* ... (no changes needed) ... */
            gold: gold,
            units: {}
        };
        Object.keys(units).forEach(id => {
            if (units[id]) {
                saveData.units[id] = {
                    count: units[id].count,
                    cost: units[id].cost
                };
            } else {
                 console.warn(`Attempted to save non-existent unit: ${id}`);
            }
        });

        try {
            localStorage.setItem(SAVE_KEY, JSON.stringify(saveData));
            if (isManual) {
                addLogMessage(`Game Manually Saved.`);
            }
            // --- CHANGE HERE: Reset the periodic save timer whenever ANY save occurs ---
            saveTimer = 0;
            // If this save was triggered by the debounce timer, clear the timeout variable
            if (!isManual && purchaseSaveTimeout) {
                // We don't strictly need to clear it here as it has already fired,
                // but good practice to nullify it after use.
                // clearTimeout(purchaseSaveTimeout); // Timer already finished if we are here
                purchaseSaveTimeout = null;
            }
            // --- END CHANGE ---
        } catch (error) {
            console.error("Error saving game:", error);
            addLogMessage("Warning: Could not save game progress!");
        }
    }

    function loadGame() { /* ... (no changes needed) ... */
         try {
            const savedDataString = localStorage.getItem(SAVE_KEY);
            if (savedDataString) {
                const loadedData = JSON.parse(savedDataString);
                gold = loadedData.gold !== undefined ? loadedData.gold : 10;

                units = {};
                Object.keys(unitDefinitions).forEach(id => {
                    const definition = unitDefinitions[id];
                    const savedUnit = loadedData.units ? loadedData.units[id] : undefined;

                    units[id] = {
                        name: definition.name,
                        gps: definition.gps,
                        description: definition.description,
                        count: savedUnit ? savedUnit.count : 0,
                        cost: savedUnit ? savedUnit.cost : definition.baseCost
                    };
                     if (units[id].count > 0 && (!savedUnit || savedUnit.cost === undefined)) {
                        units[id].cost = calculateNextCost(id);
                    }
                });

                addLogMessage("Game progress loaded.");
                return true;
            }
        } catch (error) {
            console.error("Error loading game:", error);
            addLogMessage("Warning: Could not load saved game, starting new.");
            localStorage.removeItem(SAVE_KEY);
        }
        initializeDefaultUnits();
        return false;
    }

    function resetGame() { /* ... (no changes needed) ... */
        if (window.confirm("Are you sure you want to start a new game? All progress will be lost!")) {
            try {
                localStorage.removeItem(SAVE_KEY);
            } catch (error) {
                console.error("Error clearing save data:", error);
                addLogMessage("Warning: Could not clear previous save data.");
            }
            // Also clear any pending debounced save timer
            clearTimeout(purchaseSaveTimeout);
            purchaseSaveTimeout = null;

            initializeDefaultUnits();
            calculateTotalGPS();
            saveTimer = 0;

            addLogMessage("New game started. Previous save wiped.");
            updateUI();
        } else {
            addLogMessage("New game cancelled.");
        }
    }

    function initializeDefaultUnits() { /* ... (no changes needed) ... */
        units = {};
        Object.keys(unitDefinitions).forEach(id => {
            const definition = unitDefinitions[id];
            units[id] = {
                name: definition.name,
                gps: definition.gps,
                description: definition.description,
                count: 0,
                cost: definition.baseCost
            };
        });
        gold = 10;
        totalGPS = 0;
    }

    // Main game loop
    function gameTick() {
        const goldEarnedThisTick = totalGPS;
        gold += goldEarnedThisTick;

        // --- Periodic Auto-Save Logic ---
        // Only increment timer if no debounced save is currently pending
        if (purchaseSaveTimeout === null) {
             saveTimer++;
        }
        // Trigger periodic save if interval reached AND no debounced save is pending
        if (saveTimer >= SAVE_INTERVAL_SECONDS && purchaseSaveTimeout === null) {
            // console.log("Periodic save executing..."); // Optional debug log
            saveGame(false); // saveGame now resets saveTimer internally
        }
        updateUI();
    }

    // --- UI Update Functions ---

    function updateResourceDisplay() { /* ... (no changes needed) ... */
        goldCountEl.textContent = Math.floor(gold).toLocaleString();
        gpsCountEl.textContent = totalGPS.toFixed(1);
    }

    function updateUnitList() { /* ... (no changes needed) ... */
        unitListEl.innerHTML = '';
        Object.keys(units).forEach(unitId => {
            const unit = units[unitId];
            const unitEl = document.createElement('div');
            unitEl.classList.add('unit');
            unitEl.innerHTML = `
                <div class="unit-info">
                    <span class="unit-name">${unit.name}</span>
                    <div class="unit-stats">
                        <span>Count: <span class="unit-count">${unit.count}</span></span>
                        <span>+${unit.gps.toFixed(1)} GPS each</span>
                        <span>Cost: <span class="unit-cost">${unit.cost.toLocaleString()}</span> Gold</span>
                    </div>
                    <div style="font-size:0.8em; font-style:italic; color:#777;">${unit.description}</div>
                </div>
                <button class="recruit-button" data-unit-id="${unitId}">Recruit</button>
            `;
            const button = unitEl.querySelector('.recruit-button');
            button.addEventListener('click', () => recruitUnit(unitId));
            if (gold < unit.cost) {
                button.disabled = true;
            }
            unitListEl.appendChild(unitEl);
        });
    }

    function updateUI() { /* ... (no changes needed) ... */
        updateResourceDisplay();
        updateUnitList();
    }

    // --- Initialization ---
    function initGame() {
        // Attach button listeners
        saveButton.addEventListener('click', () => {
            clearTimeout(purchaseSaveTimeout);
            purchaseSaveTimeout = null;
            saveGame(true);
        });
        newGameButton.addEventListener('click', resetGame);

        // --- ADD THIS ---
        // Best-effort save on close
        window.addEventListener('beforeunload', (event) => {
            // Don't show the confirmation dialog
            // We just want to try and save quickly.
             console.log("beforeunload triggered - attempting final save..."); // Optional: for debugging
            try {
                 saveGame(false); // Try to save (log will be suppressed)
            } catch(e) {
                 console.error("Error during beforeunload save attempt:", e);
            }
            // To prevent the confirmation dialog, do not return anything or call preventDefault.
            // If you *did* want the dialog (e.g., for a non-idle game with complex state):
            // event.preventDefault(); // Standard way
            // event.returnValue = ''; // Legacy way
        });
        // --- END ADD ---


        // Load game or set defaults
        if (!loadGame()) {
            addLogMessage("Welcome! Starting a new adventure.");
        }
        calculateTotalGPS();
        updateUI();
        setInterval(gameTick, 1000); // Start main loop
    }

    // Start the game
    initGame();
}); // End DOMContentLoaded listener