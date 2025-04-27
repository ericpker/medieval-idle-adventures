import * as state from './state.js';

// Calculate total cost for the next unit of a specific type
export function calculateNextCost(unitId) {
    const definition = state.unitDefinitions[unitId];
    const unit = state.units[unitId];
    if (!definition || !unit) return definition?.baseCost || 0; // Return base cost if unit doesn't exist yet
    // Use Math.max(0, unit.count) in case count somehow becomes negative
    return Math.ceil(definition.baseCost * Math.pow(1.15, Math.max(0, unit.count)));
}

// Calculate units that are not assigned to Jobs or Adventures
export function getIdleUnits() {
    const idle = {};
    for (const unitId in state.units) {
        let total = state.units[unitId]?.count || 0;
        let assignedToJobs = 0;
        // Sum assignments across all potential job types
        for (const jobId in state.assignments) {
            assignedToJobs += state.assignments[jobId]?.[unitId] || 0;
        }
        let assignedToAdventures = 0;
        state.activeAdventures.forEach(adv => {
            assignedToAdventures += adv.units?.[unitId] || 0;
        });
        idle[unitId] = Math.max(0, total - assignedToJobs - assignedToAdventures); // Ensure not negative
    }
    return idle;
}

// Calculate the current Gold Per Second based *only* on units assigned to Jobs
export function calculateCurrentGPS() {
    let currentGPS = 0;
    // Example: Only using 'camp_tasks' for now
    const campTaskAssignments = state.assignments.camp_tasks || {};
    for (const unitId in campTaskAssignments) {
        const count = campTaskAssignments[unitId] || 0;
        const definition = state.unitDefinitions[unitId];
        if (count > 0 && definition) {
            currentGPS += count * definition.gps;
        }
    }
    // Add GPS from other job types here if they exist later
    return currentGPS;
}