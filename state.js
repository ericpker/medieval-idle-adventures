// ----- Game State & Definitions -----

export let gold = 10;
export const SAVE_KEY = 'medievalIdleAdventureSaveData_v2';
export let saveTimer = 0;
export const SAVE_INTERVAL_SECONDS = 10;

export let purchaseSaveTimeout = null;
export const DEBOUNCE_SAVE_DELAY_MS = 2000;

export const unitDefinitions = {
    'thief': { name: 'Thief', baseCost: 10, gps: 0.5, description: 'Nimble fingers bring back small coin from camp duties.' },
    'soldier': { name: 'Soldier', baseCost: 50, gps: 3, description: 'Protects the camp, earning a steady wage.' },
    'mage': { name: 'Mage', baseCost: 250, gps: 15, description: 'Manages arcane supplies, generating value.' }
};

export const adventureDefinitions = {
    minor_loot_run: {
        name: "Minor Loot Run",
        description: "Scour the nearby woods for easy pickings.",
        duration: 60 * 1000, // 60 seconds
        calculateReward: (unitsSent) => {
            let reward = 50;
            reward += (unitsSent.thief || 0) * 35;
            reward += (unitsSent.soldier || 0) * 25;
            reward += (unitsSent.mage || 0) * 15;
            return Math.floor(reward);
        },
    },
    guard_caravan: {
        name: "Guard Caravan",
        description: "Protect a merchant caravan travelling through dangerous territory.",
        duration: 180 * 1000, // 3 minutes
        calculateReward: (unitsSent) => {
            let reward = 150;
            reward += (unitsSent.thief || 0) * 10;
            reward += (unitsSent.soldier || 0) * 90;
            reward += (unitsSent.mage || 0) * 60;
            return Math.floor(reward);
        },
    }
};

// ----- Mutable State (Loaded/Saved) -----
export let units = {};
export let assignments = { camp_tasks: {} };
export let activeAdventures = [];

// --- Helper functions to update state ---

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