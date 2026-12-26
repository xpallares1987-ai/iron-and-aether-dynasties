/**
 * Deterministic per-match telemetry collector for the Post-Match Scoreboard.
 *
 * Samples economy, army strength, and combat momentum on a fixed simulation-time
 * cadence (every 10s of gameTime, plus start and match-end snapshots) so charts
 * remain reproducible across replays and lockstep sessions with bounded memory.
 */

export interface FactionLiveState {
    resourcesBanked: number;
    armySize: number;
    workers: number;
    structures: number;
    kills: number;
    losses: number;
}

export interface FactionSample extends FactionLiveState {
    /** Cumulative gathered resources plus banked starting pool for smooth economy curves. */
    economy: number;
}

export interface AnalyticsSample {
    timeSec: number;
    factions: [FactionSample, FactionSample];
}

export interface FactionTotals {
    goldGathered: number;
    woodGathered: number;
    stoneGathered: number;
    foodGathered: number;
    unitsTrained: number;
    unitsLost: number;
    kills: number;
    buildingsLost: number;
    peakArmy: number;
    commandsIssued: number;
}

export interface MvpVeteranRecord {
    entityId: number;
    unitType: number;
    faction: 0 | 1;
    kills: number;
    rank: number;
    survived: boolean;
}

export interface MatchAnalyticsSummary {
    durationSec: number;
    playerLabel: string;
    opponentLabel: string;
    samples: readonly AnalyticsSample[];
    totals: [FactionTotals, FactionTotals];
    economyScore: [number, number];
    militaryScore: [number, number];
    overallScore: [number, number];
    mvpByFaction?: [MvpVeteranRecord | null, MvpVeteranRecord | null];
    overallMvp?: MvpVeteranRecord | null;
    veteransPromoted?: [number, number];
}

export const ANALYTICS_SAMPLE_INTERVAL_SEC = 10;
export const ANALYTICS_MAX_SAMPLES = 360;

function createEmptyTotals(): FactionTotals {
    return {
        goldGathered: 0,
        woodGathered: 0,
        stoneGathered: 0,
        foodGathered: 0,
        unitsTrained: 0,
        unitsLost: 0,
        kills: 0,
        buildingsLost: 0,
        peakArmy: 0,
        commandsIssued: 0,
    };
}

function compareVeteranCandidate(a: MvpVeteranRecord, b: MvpVeteranRecord): number {
    if (a.kills !== b.kills) return a.kills - b.kills;
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (a.survived !== b.survived) return a.survived ? 1 : -1;
    return b.entityId - a.entityId;
}

export class MatchAnalytics {
    private samples: AnalyticsSample[] = [];
    private totals: [FactionTotals, FactionTotals] = [createEmptyTotals(), createEmptyTotals()];
    private nextSampleTimeSec: number = 0;
    private lastRecordedTimeSec: number = 0;
    private veteranRecords = new Map<number, MvpVeteranRecord>();
    private veteransPromoted: [number, number] = [0, 0];

    public reset(): void {
        this.samples = [];
        this.totals = [createEmptyTotals(), createEmptyTotals()];
        this.nextSampleTimeSec = 0;
        this.lastRecordedTimeSec = 0;
        this.veteranRecords.clear();
        this.veteransPromoted = [0, 0];
    }

    public recordVeteranKill(
        entityId: number,
        unitType: number,
        faction: number,
        kills: number,
        rank: number,
        promoted: boolean,
    ): void {
        if ((faction !== 0 && faction !== 1) || kills <= 0) return;
        const existing = this.veteranRecords.get(entityId);
        if (existing) {
            existing.unitType = unitType;
            existing.kills = Math.max(existing.kills, kills);
            existing.rank = Math.max(existing.rank, rank);
            existing.survived = true;
        } else {
            this.veteranRecords.set(entityId, {
                entityId,
                unitType,
                faction,
                kills,
                rank,
                survived: true,
            });
        }
        if (promoted) {
            this.veteransPromoted[faction]++;
        }
    }

    public markVeteranFallen(entityId: number): void {
        const rec = this.veteranRecords.get(entityId);
        if (rec) {
            rec.survived = false;
        }
    }

    public recordResource(faction: number, resourceType: number, amount: number): void {
        if ((faction !== 0 && faction !== 1) || !Number.isFinite(amount) || amount <= 0) return;
        const t = this.totals[faction];
        if (resourceType === 0) t.goldGathered += amount;
        else if (resourceType === 1) t.woodGathered += amount;
        else if (resourceType === 2) t.stoneGathered += amount;
        else if (resourceType === 3) t.foodGathered += amount;
    }

    public recordUnitTrained(faction: number): void {
        if (faction !== 0 && faction !== 1) return;
        this.totals[faction].unitsTrained++;
    }

    public recordEntityDestroyed(faction: number, isBuilding: boolean): void {
        if (faction !== 0 && faction !== 1) return;
        const enemy = faction === 0 ? 1 : 0;
        if (isBuilding) {
            this.totals[faction].buildingsLost++;
        } else {
            this.totals[faction].unitsLost++;
        }
        this.totals[enemy].kills++;
    }

    public recordCommand(faction: number): void {
        if (faction !== 0 && faction !== 1) return;
        this.totals[faction].commandsIssued++;
    }

    public sampleIfDue(
        gameTimeSec: number,
        live: [FactionLiveState, FactionLiveState],
        force: boolean = false,
    ): boolean {
        const clampedTime = Math.max(0, Number.isFinite(gameTimeSec) ? gameTimeSec : 0);
        if (!force && clampedTime < this.nextSampleTimeSec) {
            return false;
        }
        // Avoid duplicate timestamp if force-sampled right after a regular sample
        if (force && this.samples.length > 0 && Math.abs(clampedTime - this.lastRecordedTimeSec) < 0.25) {
            const last = this.samples[this.samples.length - 1];
            last.factions = [this.buildSample(0, live[0]), this.buildSample(1, live[1])];
            return true;
        }

        const sample: AnalyticsSample = {
            timeSec: Math.round(clampedTime * 10) / 10,
            factions: [this.buildSample(0, live[0]), this.buildSample(1, live[1])],
        };

        this.samples.push(sample);
        this.lastRecordedTimeSec = clampedTime;

        if (!force) {
            while (this.nextSampleTimeSec <= clampedTime) {
                this.nextSampleTimeSec += ANALYTICS_SAMPLE_INTERVAL_SEC;
            }
        }

        if (this.samples.length > ANALYTICS_MAX_SAMPLES) {
            // Keep first and last, thin out interior deterministically
            const thinned: AnalyticsSample[] = [this.samples[0]];
            for (let i = 2; i < this.samples.length - 1; i += 2) {
                thinned.push(this.samples[i]);
            }
            thinned.push(this.samples[this.samples.length - 1]);
            this.samples = thinned;
        }
        return true;
    }

    private buildSample(faction: 0 | 1, live: FactionLiveState): FactionSample {
        const t = this.totals[faction];
        if (live.armySize > t.peakArmy) t.peakArmy = live.armySize;
        const gathered = t.goldGathered + t.woodGathered + t.stoneGathered + t.foodGathered;
        return {
            resourcesBanked: Math.max(0, Math.round(live.resourcesBanked)),
            armySize: Math.max(0, Math.round(live.armySize)),
            workers: Math.max(0, Math.round(live.workers)),
            structures: Math.max(0, Math.round(live.structures)),
            kills: Math.max(t.kills, Math.round(live.kills)),
            losses: Math.max(t.unitsLost, Math.round(live.losses)),
            economy: Math.round(gathered + Math.max(0, live.resourcesBanked)),
        };
    }

    public getSummary(
        durationSec: number,
        playerLabel: string = 'Player',
        opponentLabel: string = 'Opponent',
    ): MatchAnalyticsSummary {
        const totalsCopy: [FactionTotals, FactionTotals] = [
            { ...this.totals[0] },
            { ...this.totals[1] },
        ];
        const lastSample = this.samples[this.samples.length - 1];
        const economyScore: [number, number] = [0, 0];
        const militaryScore: [number, number] = [0, 0];
        const overallScore: [number, number] = [0, 0];

        for (let f = 0 as 0 | 1; f <= 1; f = (f + 1) as 0 | 1) {
            const t = totalsCopy[f];
            const liveBank = lastSample ? lastSample.factions[f].resourcesBanked : 0;
            const gathered = t.goldGathered + t.woodGathered + t.stoneGathered + t.foodGathered;
            const econ = Math.round((gathered + liveBank) * 0.5 + (lastSample?.factions[f].structures ?? 0) * 60);
            const kills = Math.max(t.kills, lastSample?.factions[f].kills ?? 0);
            const mil = Math.round(kills * 120 + t.unitsTrained * 35 + t.peakArmy * 25);
            economyScore[f] = econ;
            militaryScore[f] = mil;
            overallScore[f] = econ + mil;
        }

        const mvpByFaction: [MvpVeteranRecord | null, MvpVeteranRecord | null] = [null, null];
        let overallMvp: MvpVeteranRecord | null = null;
        for (const rec of this.veteranRecords.values()) {
            if (rec.kills <= 0) continue;
            const copy: MvpVeteranRecord = { ...rec };
            const curFac = mvpByFaction[rec.faction];
            if (!curFac || compareVeteranCandidate(copy, curFac) > 0) {
                mvpByFaction[rec.faction] = copy;
            }
            if (!overallMvp || compareVeteranCandidate(copy, overallMvp) > 0) {
                overallMvp = copy;
            }
        }

        return {
            durationSec: Math.max(0, durationSec),
            playerLabel,
            opponentLabel,
            samples: this.samples.slice(),
            totals: totalsCopy,
            economyScore,
            militaryScore,
            overallScore,
            mvpByFaction,
            overallMvp,
            veteransPromoted: [this.veteransPromoted[0], this.veteransPromoted[1]],
        };
    }
}
