export const jobDefinitions = {
    market_stall: { name: 'Market Stall', crew: { thief: 1, soldier: 1 }, gps: 6 },
    watchtower: { name: 'Watchtower', crew: { soldier: 2, mage: 1 }, gps: 32 },
};

export function isCompleteCrew(jobId, crew) {
    if (typeof jobId !== 'string' || !Object.hasOwn(jobDefinitions, jobId)) return false;
    if (!crew || typeof crew !== 'object' || Array.isArray(crew)) return false;
    const required = jobDefinitions[jobId].crew;
    return Object.keys(crew).length === Object.keys(required).length &&
        Object.entries(required).every(([id, count]) => crew[id] === count);
}
