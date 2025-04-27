document.addEventListener('DOMContentLoaded', () => {
    // --- Game State ---
    let gold = 10; // Default starting gold
    let totalGPS = 0;
    const SAVE_KEY = 'medievalIdleSaveData'; // Key for localStorage
    let saveTimer = 0; // Counter for periodic saving
    const SAVE_INTERVAL_SECONDS = 5; // Save every 5 seconds

    // Define recruitable units (Store only base data here)
    const unitDefinitions = {
        'thief': { name: 'Thief', baseCost: 10, gps: 0.5, description: 'Nimble fingers bring back small coin.' },
        'soldier': { name: 'Soldier', baseCost: 50, gps: 3, description: 'Protects caravans, earning a steady wage.' },
        'mage': { name: 'Mage', baseCost: 250, gps: 15, description: 'Conjures valuables from arcane quests.' }
        // Add more units here later!
    };

    // Runtime unit state (will be loaded/saved)
    let units = {}; // Use an object keyed by ID for easier lookup/saving

    // --- DOM Elements ---
    const goldCountEl = document.getElementById('gold-count');
    const gpsCountEl = document.getElementById('gps-count');
    const unitListEl = document.getElementById('unit-list');
    const logMessagesEl = document.getElementById('log-messages');

    // --- Game Logic Functions ---

    function calculateNextCost(unitId) {
        const definition = unitDefinitions[unitId];
        const unit = units[unitId];
        if (!definition || !unit) return 0;
        // Use Math.max(0, unit.count) in case count somehow becomes negative
        return Math.ceil(definition.baseCost * Math.pow(1.15, Math.max(0, unit.count)));
    }

    function calculateTotalGPS() {
        totalGPS = Object.keys(units).reduce((sum, unitId) => {
            const unit = units[unitId];
            const definition = unitDefinitions[unitId];
            return sum + (unit.count * definition.gps);
        }, 0);
    }

    function addLogMessage(message) {
        const logEntry = document.createElement('div');
        logEntry.textContent = message;
        logMessagesEl.insertBefore(logEntry, logMessagesEl.firstChild);
        if (logMessagesEl.children.length > 10) {
            logMessagesEl.removeChild(logMessagesEl.lastChild);
        }
    }

    function recruitUnit(unitId) {
        const unit = units[unitId];
        const definition = unitDefinitions[unitId];
        if (!unit || !definition) return;

        if (gold >= unit.cost) {
            gold -= unit.cost;
            unit.count++;
            unit.cost = calculateNextCost(unitId); // Update cost for the next one
            calculateTotalGPS();
            addLogMessage(`Recruited a ${definition.name}!`);
            updateUI();
            saveGame(); // Save immediately after purchase
        } else {
            addLogMessage(`Not enough gold for a ${definition.name}.`);
        }
    }

    // --- Save/Load Functions ---

    function saveGame() {
        const saveData = {
            gold: gold,
            units: {} // Save only count and cost per unit
        };
        Object.keys(units).forEach(id => {
            saveData.units[id] = {
                count: units[id].count,
                cost: units[id].cost // Save the calculated cost
            };
        });

        try {
            localStorage.setItem(SAVE_KEY, JSON.stringify(saveData));
            // console.log("Game Saved!"); // Optional debug message
        } catch (error) {
            console.error("Error saving game:", error);
            addLogMessage("Warning: Could not save game progress!");
        }
    }

    function loadGame() {
        try {
            const savedDataString = localStorage.getItem(SAVE_KEY);
            if (savedDataString) {
                const loadedData = JSON.parse(savedDataString);

                // Load Gold
                gold = loadedData.gold !== undefined ? loadedData.gold : 10; // Fallback

                // Load Units - Crucially, merge with definitions
                units = {}; // Start with empty units state
                Object.keys(unitDefinitions).forEach(id => {
                    const definition = unitDefinitions[id];
                    const savedUnit = loadedData.units ? loadedData.units[id] : undefined;

                    units[id] = {
                        // Start with definition data
                        name: definition.name,
                        gps: definition.gps,
                        description: definition.description,
                        // Overwrite with saved data if available, else use defaults
                        count: savedUnit ? savedUnit.count : 0,
                        // Important: Use saved cost if available, otherwise calculate initial cost
                        cost: savedUnit ? savedUnit.cost : calculateNextCost(id) // Initial cost if no save
                    };
                    // Edge case: If saved cost is missing but count > 0, recalculate
                    if (savedUnit && savedUnit.cost === undefined && units[id].count > 0) {
                         units[id].cost = calculateNextCost(id);
                    }
                     // If no save data at all for this unit, ensure cost is base cost
                    if (!savedUnit) {
                        units[id].cost = definition.baseCost;
                    }
                });

                addLogMessage("Game progress loaded.");
                return true; // Indicate success
            }
        } catch (error) {
            console.error("Error loading game:", error);
            addLogMessage("Warning: Could not load saved game, starting new.");
            localStorage.removeItem(SAVE_KEY); // Clear potentially corrupted save
        }

        // If load failed or no save exists, initialize default units state
        initializeDefaultUnits();
        return false; // Indicate failure or no save found
    }

    // Initialize unit state if no save is loaded
    function initializeDefaultUnits() {
        units = {};
        Object.keys(unitDefinitions).forEach(id => {
            const definition = unitDefinitions[id];
            units[id] = {
                name: definition.name,
                gps: definition.gps,
                description: definition.description,
                count: 0,
                cost: definition.baseCost // Start with base cost
            };
        });
        gold = 10; // Reset gold too
    }


    // Main game loop (runs every second)
    function gameTick() {
        const goldEarnedThisTick = totalGPS; // Calculate before modifying gold
        gold += goldEarnedThisTick;

        // Periodic Save Logic
        saveTimer++;
        if (saveTimer >= SAVE_INTERVAL_SECONDS) {
            saveGame();
            saveTimer = 0;
        }

        updateUI(); // Update display after calculations
    }

    // --- UI Update Functions ---

    function updateResourceDisplay() {
        goldCountEl.textContent = Math.floor(gold).toLocaleString();
        gpsCountEl.textContent = totalGPS.toFixed(1);
    }

    function updateUnitList() {
        unitListEl.innerHTML = ''; // Clear existing list

        Object.keys(units).forEach(unitId => {
            const unit = units[unitId];
            // const definition = unitDefinitions[unitId]; // Not needed here anymore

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

    function updateUI() {
        updateResourceDisplay();
        updateUnitList();
    }

    // --- Initialization ---
    function initGame() {
        if (!loadGame()) {
             // If loadGame failed or returned false (no save), ensure defaults are set.
             // initializeDefaultUnits() is called inside loadGame on failure/no save.
            addLogMessage("Welcome! Starting a new adventure.");
        }
        // Crucially, calculate GPS *after* loading state
        calculateTotalGPS();
        updateUI(); // Render initial state (loaded or default)
        setInterval(gameTick, 1000); // Start the game loop
    }

    // Start the game when the DOM is ready
    initGame();
});