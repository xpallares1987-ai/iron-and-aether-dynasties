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
    /** Cumulative damage dealt by this faction up to this sample timestamp. */
    damageDealt?: number;
    /** Cumulative healing restored by this faction up to this sample timestamp. */
    healingDone?: number;
    /** Cumulative per-resource collection totals up to this sample timestamp. */
    goldGathered?: number;
    woodGathered?: number;
    stoneGathered?: number;
    foodGathered?: number;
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

export interface UnitPerformanceRecord {
    entityId: number;
    unitType: number;
    faction: 0 | 1;
    damageDealt: number;
    healingDone: number;
    resourcesGathered: number;
    kills: number;
    survived: boolean;
}

export interface TopUnitLeaders {
    damageDealer: UnitPerformanceRecord | null;
    healer: UnitPerformanceRecord | null;
    resourceGatherer: UnitPerformanceRecord | null;
}

export interface MvpPlayerSummary {
    faction: 0 | 1;
    label: string;
    overallScore: number;
    economyScore: number;
    militaryScore: number;
    kills: number;
    unitsLost: number;
    damageDealt: number;
    healingDone: number;
    resourcesGathered: number;
}

export interface CombatHeatmapCell {
    col: number;
    row: number;
    /** World-space center coordinate of this matrix cell. */
    x: number;
    y: number;
    damageDealt: [number, number];
    healingDone: [number, number];
    kills: [number, number];
    losses: [number, number];
    /** Dominant unit type ID for each faction in this coordinate cell (-1 if none). */
    topUnitType: [number, number];
    /** Simulation timestamp (ms) of peak activity in this sector for replay jump. */
    peakTimeMs: number;
}

export interface CombatHeatmapData {
    cols: number;
    rows: number;
    worldWidth: number;
    worldHeight: number;
    cells: CombatHeatmapCell[];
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
    objectivesCaptured?: [number, number];
    totalDamageDealt?: [number, number];
    totalHealingDone?: [number, number];
    topUnits?: TopUnitLeaders;
    topUnitsByFaction?: [TopUnitLeaders, TopUnitLeaders];
    mvpPlayer?: MvpPlayerSummary;
    combatHeatmap?: CombatHeatmapData;
}

export const ANALYTICS_SAMPLE_INTERVAL_SEC = 10;
export const ANALYTICS_MAX_SAMPLES = 360;
export const HEATMAP_COLS = 16;
export const HEATMAP_ROWS = 12;

export function computeCellEffectiveness(cell: CombatHeatmapCell, faction: 0 | 1): number {
    return Math.round(
        cell.damageDealt[faction] +
        cell.healingDone[faction] * 0.75 +
        cell.kills[faction] * 250 -
        cell.losses[faction] * 160,
    );
}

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

function compareUnitLeader(
    a: UnitPerformanceRecord,
    b: UnitPerformanceRecord,
    metric: 'damageDealt' | 'healingDone' | 'resourcesGathered',
): number {
    if (a[metric] !== b[metric]) return a[metric] - b[metric];
    if (a.survived !== b.survived) return a.survived ? 1 : -1;
    if (a.kills !== b.kills) return a.kills - b.kills;
    return b.entityId - a.entityId;
}

function cloneRoundedUnitStat(rec: UnitPerformanceRecord): UnitPerformanceRecord {
    return {
        entityId: rec.entityId,
        unitType: rec.unitType,
        faction: rec.faction,
        damageDealt: Math.round(rec.damageDealt),
        healingDone: Math.round(rec.healingDone),
        resourcesGathered: Math.round(rec.resourcesGathered),
        kills: rec.kills,
        survived: rec.survived,
    };
}

interface HeatmapBucket {
    col: number;
    row: number;
    damageDealt: [number, number];
    healingDone: [number, number];
    kills: [number, number];
    losses: [number, number];
    unitContrib: [Map<number, number>, Map<number, number>];
    peakWeight: number;
    peakTimeMs: number;
}

export class MatchAnalytics {
    private samples: AnalyticsSample[] = [];
    private totals: [FactionTotals, FactionTotals] = [createEmptyTotals(), createEmptyTotals()];
    private nextSampleTimeSec: number = 0;
    private lastRecordedTimeSec: number = 0;
    private veteranRecords = new Map<number, MvpVeteranRecord>();
    private unitStats = new Map<number, UnitPerformanceRecord>();
    private heatmapBuckets = new Map<number, HeatmapBucket>();
    private worldWidth: number = 2000;
    private worldHeight: number = 2000;
    private totalDamageDealt: [number, number] = [0, 0];
    private totalHealingDone: [number, number] = [0, 0];
    private veteransPromoted: [number, number] = [0, 0];
    private objectivesCaptured: [number, number] = [0, 0];

    public reset(): void {
        this.samples = [];
        this.totals = [createEmptyTotals(), createEmptyTotals()];
        this.nextSampleTimeSec = 0;
        this.lastRecordedTimeSec = 0;
        this.veteranRecords.clear();
        this.unitStats.clear();
        this.heatmapBuckets.clear();
        this.totalDamageDealt = [0, 0];
        this.totalHealingDone = [0, 0];
        this.veteransPromoted = [0, 0];
        this.objectivesCaptured = [0, 0];
    }

    public setWorldBounds(width: number, height: number): void {
        if (Number.isFinite(width) && width > 0) this.worldWidth = width;
        if (Number.isFinite(height) && height > 0) this.worldHeight = height;
    }

    private getOrCreateHeatmapBucket(x: number, y: number): HeatmapBucket | null {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
        const nx = Math.max(0, Math.min(0.999999, x / Math.max(1, this.worldWidth)));
        const ny = Math.max(0, Math.min(0.999999, y / Math.max(1, this.worldHeight)));
        const col = Math.floor(nx * HEATMAP_COLS);
        const row = Math.floor(ny * HEATMAP_ROWS);
        const key = row * HEATMAP_COLS + col;
        let bucket = this.heatmapBuckets.get(key);
        if (!bucket) {
            bucket = {
                col,
                row,
                damageDealt: [0, 0],
                healingDone: [0, 0],
                kills: [0, 0],
                losses: [0, 0],
                unitContrib: [new Map<number, number>(), new Map<number, number>()],
                peakWeight: 0,
                peakTimeMs: 0,
            };
            this.heatmapBuckets.set(key, bucket);
        }
        return bucket;
    }

    private getOrCreateUnitStat(entityId: number, unitType: number, faction: 0 | 1): UnitPerformanceRecord {
        let rec = this.unitStats.get(entityId);
        if (!rec) {
            rec = {
                entityId,
                unitType,
                faction,
                damageDealt: 0,
                healingDone: 0,
                resourcesGathered: 0,
                kills: 0,
                survived: true,
            };
            this.unitStats.set(entityId, rec);
        } else {
            rec.unitType = unitType;
            rec.faction = faction;
        }
        return rec;
    }

    public recordUnitDamage(
        entityId: number,
        unitType: number,
        faction: number,
        amount: number,
        x?: number,
        y?: number,
        timeSec?: number,
    ): void {
        if ((faction !== 0 && faction !== 1) || !Number.isFinite(amount) || amount <= 0) return;
        this.totalDamageDealt[faction] += amount;
        if (entityId >= 0) {
            const rec = this.getOrCreateUnitStat(entityId, unitType, faction);
            rec.damageDealt += amount;
        }
        if (x !== undefined && y !== undefined) {
            const bucket = this.getOrCreateHeatmapBucket(x, y);
            if (bucket) {
                bucket.damageDealt[faction] += amount;
                if (unitType >= 0) {
                    const prev = bucket.unitContrib[faction].get(unitType) ?? 0;
                    bucket.unitContrib[faction].set(unitType, prev + amount);
                }
                if (timeSec !== undefined && Number.isFinite(timeSec) && amount >= bucket.peakWeight) {
                    bucket.peakWeight = amount;
                    bucket.peakTimeMs = Math.max(0, Math.round(timeSec * 1000));
                }
            }
        }
    }

    public recordUnitHeal(
        entityId: number,
        unitType: number,
        faction: number,
        amount: number,
        x?: number,
        y?: number,
        timeSec?: number,
    ): void {
        if ((faction !== 0 && faction !== 1) || !Number.isFinite(amount) || amount <= 0) return;
        this.totalHealingDone[faction] += amount;
        if (entityId >= 0) {
            const rec = this.getOrCreateUnitStat(entityId, unitType, faction);
            rec.healingDone += amount;
        }
        if (x !== undefined && y !== undefined) {
            const bucket = this.getOrCreateHeatmapBucket(x, y);
            if (bucket) {
                bucket.healingDone[faction] += amount;
                if (unitType >= 0) {
                    const prev = bucket.unitContrib[faction].get(unitType) ?? 0;
                    bucket.unitContrib[faction].set(unitType, prev + amount * 0.75);
                }
                if (timeSec !== undefined && Number.isFinite(timeSec) && bucket.peakWeight === 0) {
                    bucket.peakWeight = amount * 0.75;
                    bucket.peakTimeMs = Math.max(0, Math.round(timeSec * 1000));
                }
            }
        }
    }

    public recordUnitResourceGathered(entityId: number, unitType: number, faction: number, amount: number): void {
        if ((faction !== 0 && faction !== 1) || !Number.isFinite(amount) || amount <= 0) return;
        if (entityId >= 0) {
            const rec = this.getOrCreateUnitStat(entityId, unitType, faction);
            rec.resourcesGathered += amount;
        }
    }

    public markUnitFallen(entityId: number): void {
        const vet = this.veteranRecords.get(entityId);
        if (vet) {
            vet.survived = false;
        }
        const stat = this.unitStats.get(entityId);
        if (stat) {
            stat.survived = false;
        }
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
        if (entityId >= 0) {
            const stat = this.getOrCreateUnitStat(entityId, unitType, faction);
            stat.kills = Math.max(stat.kills, kills);
            stat.survived = true;
        }
        if (promoted) {
            this.veteransPromoted[faction]++;
        }
    }

    public markVeteranFallen(entityId: number): void {
        this.markUnitFallen(entityId);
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

    public recordEntityDestroyed(
        faction: number,
        isBuilding: boolean,
        x?: number,
        y?: number,
        timeSec?: number,
    ): void {
        if (faction !== 0 && faction !== 1) return;
        const enemy = faction === 0 ? 1 : 0;
        if (isBuilding) {
            this.totals[faction].buildingsLost++;
        } else {
            this.totals[faction].unitsLost++;
        }
        this.totals[enemy].kills++;
        if (x !== undefined && y !== undefined) {
            const bucket = this.getOrCreateHeatmapBucket(x, y);
            if (bucket) {
                bucket.losses[faction]++;
                bucket.kills[enemy]++;
                if (timeSec !== undefined && Number.isFinite(timeSec) && 250 >= bucket.peakWeight) {
                    bucket.peakWeight = 250;
                    bucket.peakTimeMs = Math.max(0, Math.round(timeSec * 1000));
                }
            }
        }
    }

    public recordCommand(faction: number): void {
        if (faction !== 0 && faction !== 1) return;
        this.totals[faction].commandsIssued++;
    }

    public recordObjectiveCaptured(faction: number): void {
        if (faction !== 0 && faction !== 1) return;
        this.objectivesCaptured[faction]++;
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
            damageDealt: Math.round(this.totalDamageDealt[faction]),
            healingDone: Math.round(this.totalHealingDone[faction]),
            goldGathered: Math.round(t.goldGathered),
            woodGathered: Math.round(t.woodGathered),
            stoneGathered: Math.round(t.stoneGathered),
            foodGathered: Math.round(t.foodGathered),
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

        const emptyLeaders = (): TopUnitLeaders => ({
            damageDealer: null,
            healer: null,
            resourceGatherer: null,
        });
        const topUnits: TopUnitLeaders = emptyLeaders();
        const topUnitsByFaction: [TopUnitLeaders, TopUnitLeaders] = [emptyLeaders(), emptyLeaders()];

        for (const rec of this.unitStats.values()) {
            const copy = cloneRoundedUnitStat(rec);
            const facLeaders = topUnitsByFaction[rec.faction];

            if (copy.damageDealt > 0) {
                if (!topUnits.damageDealer || compareUnitLeader(copy, topUnits.damageDealer, 'damageDealt') > 0) {
                    topUnits.damageDealer = copy;
                }
                if (!facLeaders.damageDealer || compareUnitLeader(copy, facLeaders.damageDealer, 'damageDealt') > 0) {
                    facLeaders.damageDealer = copy;
                }
            }
            if (copy.healingDone > 0) {
                if (!topUnits.healer || compareUnitLeader(copy, topUnits.healer, 'healingDone') > 0) {
                    topUnits.healer = copy;
                }
                if (!facLeaders.healer || compareUnitLeader(copy, facLeaders.healer, 'healingDone') > 0) {
                    facLeaders.healer = copy;
                }
            }
            if (copy.resourcesGathered > 0) {
                if (!topUnits.resourceGatherer || compareUnitLeader(copy, topUnits.resourceGatherer, 'resourcesGathered') > 0) {
                    topUnits.resourceGatherer = copy;
                }
                if (!facLeaders.resourceGatherer || compareUnitLeader(copy, facLeaders.resourceGatherer, 'resourcesGathered') > 0) {
                    facLeaders.resourceGatherer = copy;
                }
            }
        }

        const totalDamageDealt: [number, number] = [
            Math.round(this.totalDamageDealt[0]),
            Math.round(this.totalDamageDealt[1]),
        ];
        const totalHealingDone: [number, number] = [
            Math.round(this.totalHealingDone[0]),
            Math.round(this.totalHealingDone[1]),
        ];

        const gatheredByFaction: [number, number] = [
            Math.round(totalsCopy[0].goldGathered + totalsCopy[0].woodGathered + totalsCopy[0].stoneGathered + totalsCopy[0].foodGathered),
            Math.round(totalsCopy[1].goldGathered + totalsCopy[1].woodGathered + totalsCopy[1].stoneGathered + totalsCopy[1].foodGathered),
        ];

        let mvpFaction: 0 | 1 = 0;
        if (overallScore[1] !== overallScore[0]) {
            mvpFaction = overallScore[1] > overallScore[0] ? 1 : 0;
        } else if (totalsCopy[1].kills !== totalsCopy[0].kills) {
            mvpFaction = totalsCopy[1].kills > totalsCopy[0].kills ? 1 : 0;
        } else if (totalDamageDealt[1] !== totalDamageDealt[0]) {
            mvpFaction = totalDamageDealt[1] > totalDamageDealt[0] ? 1 : 0;
        } else if (gatheredByFaction[1] !== gatheredByFaction[0]) {
            mvpFaction = gatheredByFaction[1] > gatheredByFaction[0] ? 1 : 0;
        }

        const mvpPlayer: MvpPlayerSummary = {
            faction: mvpFaction,
            label: mvpFaction === 0 ? playerLabel : opponentLabel,
            overallScore: overallScore[mvpFaction],
            economyScore: economyScore[mvpFaction],
            militaryScore: militaryScore[mvpFaction],
            kills: totalsCopy[mvpFaction].kills,
            unitsLost: totalsCopy[mvpFaction].unitsLost,
            damageDealt: totalDamageDealt[mvpFaction],
            healingDone: totalHealingDone[mvpFaction],
            resourcesGathered: gatheredByFaction[mvpFaction],
        };

        const cellW = this.worldWidth / HEATMAP_COLS;
        const cellH = this.worldHeight / HEATMAP_ROWS;
        const heatmapCells: CombatHeatmapCell[] = [];
        for (const bucket of this.heatmapBuckets.values()) {
            const pickTopUnit = (contrib: Map<number, number>): number => {
                let bestType = -1;
                let bestVal = 0;
                for (const [uType, val] of contrib.entries()) {
                    if (val > bestVal) {
                        bestVal = val;
                        bestType = uType;
                    }
                }
                return bestType;
            };
            heatmapCells.push({
                col: bucket.col,
                row: bucket.row,
                x: Math.round((bucket.col + 0.5) * cellW),
                y: Math.round((bucket.row + 0.5) * cellH),
                damageDealt: [Math.round(bucket.damageDealt[0]), Math.round(bucket.damageDealt[1])],
                healingDone: [Math.round(bucket.healingDone[0]), Math.round(bucket.healingDone[1])],
                kills: [bucket.kills[0], bucket.kills[1]],
                losses: [bucket.losses[0], bucket.losses[1]],
                topUnitType: [pickTopUnit(bucket.unitContrib[0]), pickTopUnit(bucket.unitContrib[1])],
                peakTimeMs: bucket.peakTimeMs,
            });
        }
        heatmapCells.sort((a, b) => (a.row - b.row) || (a.col - b.col));

        const combatHeatmap: CombatHeatmapData = {
            cols: HEATMAP_COLS,
            rows: HEATMAP_ROWS,
            worldWidth: this.worldWidth,
            worldHeight: this.worldHeight,
            cells: heatmapCells,
        };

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
            objectivesCaptured: [this.objectivesCaptured[0], this.objectivesCaptured[1]],
            totalDamageDealt,
            totalHealingDone,
            topUnits,
            topUnitsByFaction,
            mvpPlayer,
            combatHeatmap,
        };
    }
}
