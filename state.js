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
    'mage': { name: 'Mage', baseCost: 250, gps: 15, description: 'Manages arcane supplies, generating value.' },
    'ranger': { name: 'Ranger', baseCost: 1000, gps: 55, advanced: true, description: 'Hunts for camp and guides crews along the Greenwood Trail.' },
    'healer': { name: 'Healer', baseCost: 4000, gps: 220, advanced: true, description: 'Brews tonics at camp and delivers remedies to villages.' },
    'knight': { name: 'Knight', baseCost: 16000, gps: 900, advanced: true, description: 'Trains the camp guard and leads the Royal Escort.' }
};

// Keep the original payouts on short trips. Later recruits earn their usual camp wages.
function shortTrip(minutes, baseGold, originalPayouts) {
    const seconds = minutes * 60;
    return {
        duration: seconds * 1000,
        calculateReward(unitsSent) {
            let reward = baseGold;
            for (const [id, unit] of Object.entries(unitDefinitions)) {
                const payout = originalPayouts[id] ?? unit.gps * seconds;
                reward += (unitsSent[id] || 0) * payout;
            }
            return Math.floor(reward);
        },
    };
}

function longTrip(name, minutes, first, second) {
    const seconds = minutes * 60;
    const roles = `${unitDefinitions[first].name} or ${unitDefinitions[second].name}`;
    return {
        name,
        advanced: true,
        description: `Each ${roles} earns 50% more than at camp. Other units earn 20% more.`,
        duration: seconds * 1000,
        calculateReward(unitsSent) {
            let reward = 0;
            for (const [id, unit] of Object.entries(unitDefinitions)) {
                const percent = id === first || id === second ? 150 : 120;
                reward += (unitsSent[id] || 0) * unit.gps * seconds * percent / 100;
            }
            return reward;
        },
    };
}

export const adventureDefinitions = {
    minor_loot_run: {
        name: "Minor Loot Run",
        description: "Scour the nearby woods for easy pickings.",
        ...shortTrip(1, 50, { thief: 35, soldier: 25, mage: 15 }),
    },
    guard_caravan: {
        name: "Guard Caravan",
        description: "Protect a merchant caravan travelling through dangerous territory.",
        ...shortTrip(3, 150, { thief: 10, soldier: 90, mage: 60 }),
    },
    greenwood_trail: longTrip("Greenwood Trail", 5, 'ranger', 'thief'),
    deliver_remedies: longTrip("Deliver Remedies", 15, 'healer', 'mage'),
    royal_escort: longTrip("Royal Escort", 60, 'knight', 'soldier'),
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