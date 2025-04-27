// ----- Game State & Definitions -----

export let gold = 10;
export const SAVE_KEY = 'medievalIdleAdventureSaveData_v2'; // Updated key
export let saveTimer = 0; // Timer for periodic auto-save
export const SAVE_INTERVAL_SECONDS = 10;

// Debounce Save Logic
export let purchaseSaveTimeout = null; // Stores the timeout ID for debouncing
export const DEBOUNCE_SAVE_DELAY_MS = 2000; // Save 2 seconds after the last purchase

// Base unit definitions (expandable)
export const unitDefinitions = {
    'thief': { name: 'Thief', baseCost: 10, gps: 0.5, description: 'Nimble fingers bring back small coin from camp duties.' },
    'soldier': { name: 'Soldier', baseCost: 50, gps: 3, description: 'Protects the camp, earning a steady wage.' },
    'mage': { name: 'Mage', baseCost: 250, gps: 15, description: 'Manages arcane supplies, generating value.' }
};

// Definition of available adventures (expandable)
export const adventureDefinitions = {
    minor_loot_run: {
        name: "Minor Loot Run",
        description: "Scour the nearby woods for easy pickings.",
        duration: 60 * 1000, // 60 seconds
        calculateReward: (unitsSent) => {
            let reward = 50; // Base reward
            reward += (unitsSent.thief || 0) * 35; // Thieves are good at this
            reward += (unitsSent.soldier || 0) * 25; // Soldiers find less, maybe protect?
            reward += (unitsSent.mage || 0) * 15; // Mages less suited?
            return Math.floor(reward);
        },
        // requirements: { min_soldier: 1 } // Example for later
    },
    guard_caravan: {
        name: "Guard Caravan",
        description: "Protect a merchant caravan travelling through dangerous territory.",
        duration: 180 * 1000, // 3 minutes
        calculateReward: (unitsSent) => {
            let reward = 150; // Base reward
            reward += (unitsSent.thief || 0) * 10; // Thieves less useful here
            reward += (unitsSent.soldier || 0) * 90; // Soldiers are crucial
            reward += (unitsSent.mage || 0) * 60; // Mages can provide magical defense
            return Math.floor(reward);
        },
        // requirements: { min_soldier: 2 } // Example for later
    }
};


// ----- Mutable State (Loaded/Saved) -----
// These are initialized properly in initializeDefaultState or loadGame

// Runtime unit state (tracks totals and costs)
export let units = {}; // e.g., units.thief = { count: 5, cost: 15 }

// State for Assignments
export let assignments = {
    camp_tasks: {} // Example Job: Populated with unitIds
};

// State for Adventures
export let activeAdventures = []; // Array of adventure objects

// --- Helper functions to update state ---
// (Needed because modules don't allow direct reassignment of imported primitives/objects easily)

export function setGold(newGold) {
    gold = newGold;
}

export function setUnits(newUnits) {
    units = newUnits;
}

export function setAssignments(newAssignments) {
    assignments = newAssignments;
}

export function setActiveAdventures(newActiveAdventures) {
    activeAdventures = newActiveAdventures;
}

export function setSaveTimer(newTime) {
    saveTimer = newTime;
}

export function setPurchaseSaveTimeout(newTimeout) {
    purchaseSaveTimeout = newTimeout;
}