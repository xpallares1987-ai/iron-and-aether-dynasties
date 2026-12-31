import type { Game } from '../Game';
import { 
    ActiveEntities, DynasticAgeState, SacredSiteState, Masks, ComponentMask, Transform, 
    Combat, Faction, Render, UnitType 
} from '../ecs/Components';
import { SKIRMISH_OBJECTIVES, getFactionObjectiveBonuses } from '../world/SkirmishObjectives';

export interface LandmarkDef {
    unitType: number;
    faction: 'Humans' | 'Orcs' | 'Undead' | 'NightElves';
    fromAge: number;
    toAge: number;
    name: string;
    description: string;
    icon: string;
    color: number;
    focus: 'Economic' | 'Military' | 'Defensive' | 'Religious' | 'Technological';
    perkSummary: string;
}

export const LANDMARK_DATABASE: Record<number, LandmarkDef> = {
    // --- HUMANS ---
    170: {
        unitType: 170, faction: 'Humans', fromAge: 1, toAge: 2,
        name: 'Chamber of Commerce', icon: 'trending-up', color: 0x38bdf8,
        description: 'Generates passive gold (+2.0/s) and boosts all market commodity exchange trade margins by +15%.',
        focus: 'Economic', perkSummary: '+2.0 Gold/s & +15% Market Trade Profits'
    },
    171: {
        unitType: 171, faction: 'Humans', fromAge: 1, toAge: 2,
        name: 'Aachen Chapel of Iron', icon: 'sun', color: 0xfbbf24,
        description: 'Radiates a 200px Holy Aura that boosts nearby villager harvesting and mining speed by +25%.',
        focus: 'Economic', perkSummary: '+25% Villager Harvesting in 200px Aura'
    },
    172: {
        unitType: 172, faction: 'Humans', fromAge: 2, toAge: 3,
        name: 'Royal Knight Armory', icon: 'shield', color: 0x60a5fa,
        description: 'Reduces Knight cavalry costs by 25% and grants Knights a charging stun impact on initial strikes.',
        focus: 'Military', perkSummary: '-25% Knight Cost & Charging Stun'
    },
    173: {
        unitType: 173, faction: 'Humans', fromAge: 2, toAge: 3,
        name: 'Burgrave Siege Foundry', icon: 'hammer', color: 0xf97316,
        description: 'Produces catapults, rams, and trebuchets +50% faster at a 20% resource discount.',
        focus: 'Military', perkSummary: '+50% Siege Train Speed & -20% Cost'
    },
    174: {
        unitType: 174, faction: 'Humans', fromAge: 3, toAge: 4,
        name: 'High Palace of the Sun', icon: 'crown', color: 0xfef08a,
        description: 'Colossal 3,800 HP fortified citadel equipped with triple long-range repeating bombard cannons.',
        focus: 'Defensive', perkSummary: '3,800 HP Triple-Cannon Citadel'
    },
    175: {
        unitType: 175, faction: 'Humans', fromAge: 3, toAge: 4,
        name: 'Grand Guild Cathedral', icon: 'sparkles', color: 0xc084fc,
        description: 'Generates +15 Divine Favor per second and periodically summons elite High Inquisitors.',
        focus: 'Religious', perkSummary: '+15 Favor/s & High Inquisitor Summons'
    },

    // --- ORCS ---
    176: {
        unitType: 176, faction: 'Orcs', fromAge: 1, toAge: 2,
        name: 'War Chief Totem Grounds', icon: 'swords', color: 0xef4444,
        description: 'All melee infantry gain +15% bonus attack damage and +30 Max HP.',
        focus: 'Military', perkSummary: '+15% Melee Damage & +30 HP'
    },
    177: {
        unitType: 177, faction: 'Orcs', fromAge: 1, toAge: 2,
        name: 'Great Beast Pit', icon: 'footprints', color: 0xd97706,
        description: 'Trains Dire Wolf beast scouts and accelerates food and hunting income by +25%.',
        focus: 'Economic', perkSummary: 'Dire Wolf Scouts & +25% Food Rate'
    },
    178: {
        unitType: 178, faction: 'Orcs', fromAge: 2, toAge: 3,
        name: 'Bloodpact Stronghold', icon: 'flame', color: 0xb91c1c,
        description: 'Friendly units entering combat gain +35% attack speed bloodlust frenzy for 8 seconds.',
        focus: 'Military', perkSummary: '+35% Combat Attack Speed Frenzy'
    },
    179: {
        unitType: 179, faction: 'Orcs', fromAge: 2, toAge: 3,
        name: 'Iron Juggernaut Yard', icon: 'shield-alert', color: 0x78350f,
        description: 'Produces heavily armored Orcish Demolishers and reinforced siege rams with 30% bonus siege damage.',
        focus: 'Military', perkSummary: 'Heavy Demolishers & +30% Siege Damage'
    },
    180: {
        unitType: 180, faction: 'Orcs', fromAge: 3, toAge: 4,
        name: 'Volcano Altar of Rage', icon: 'flame', color: 0xe11d48,
        description: 'Triggers periodic molten magma eruptions dealing 160 AoE damage to attacking enemy armies.',
        focus: 'Defensive', perkSummary: '160 AoE Periodic Magma Eruptions'
    },
    181: {
        unitType: 181, faction: 'Orcs', fromAge: 3, toAge: 4,
        name: 'Warlord Throne Citadel', icon: 'crown', color: 0xf59e0b,
        description: 'All military structures train combat units +35% faster across the entire empire.',
        focus: 'Technological', perkSummary: '+35% Empire-Wide Military Training'
    },

    // --- UNDEAD ---
    182: {
        unitType: 182, faction: 'Undead', fromAge: 1, toAge: 2,
        name: 'Crypt of the Plaguefather', icon: 'skull', color: 0x22c55e,
        description: 'Corpse generation rate is doubled; fresh corpses heal nearby Undead units by +5 HP/s.',
        focus: 'Economic', perkSummary: '2x Corpse Rate & Corpse Healing'
    },
    183: {
        unitType: 183, faction: 'Undead', fromAge: 1, toAge: 2,
        name: 'Necromantic Ossuary', icon: 'sparkles', color: 0xa855f7,
        description: 'Reduces skeleton summon mana and cooldown costs by 50% and raises skeleton duration.',
        focus: 'Military', perkSummary: '-50% Skeleton Cooldown & Mana'
    },
    184: {
        unitType: 184, faction: 'Undead', fromAge: 2, toAge: 3,
        name: 'Spire of the Dreadwraith', icon: 'heart', color: 0x7e22ce,
        description: 'Radiates a 220px vampiric aura granting 25% lifesteal healing to all friendly attacks.',
        focus: 'Military', perkSummary: '25% Vampiric Lifesteal Aura'
    },
    185: {
        unitType: 185, faction: 'Undead', fromAge: 2, toAge: 3,
        name: 'Fleshhulk Flesh Works', icon: 'skull', color: 0x15803d,
        description: 'Produces colossal Flesh Golems with Cleave damage and +25% Max HP.',
        focus: 'Military', perkSummary: 'Colossal Flesh Golems with Cleave'
    },
    186: {
        unitType: 186, faction: 'Undead', fromAge: 3, toAge: 4,
        name: 'Citadel of Eternal Night', icon: 'moon', color: 0x6b21a8,
        description: 'Permanently invokes nocturnal eclipse bonuses (+20% unit speed, vision range) at all times.',
        focus: 'Technological', perkSummary: 'Permanent Nocturnal Eclipse Buffs'
    },
    187: {
        unitType: 187, faction: 'Undead', fromAge: 3, toAge: 4,
        name: 'Soul Phylactery Nexus', icon: 'sparkles', color: 0x9333ea,
        description: 'Fallen heroes are resurrected instantly for 0 resource cost once every 180 seconds.',
        focus: 'Religious', perkSummary: 'Free Instant Hero Resurrection (180s)'
    },

    // --- NIGHT ELVES ---
    188: {
        unitType: 188, faction: 'NightElves', fromAge: 1, toAge: 2,
        name: 'Grove of the Ancients', icon: 'trees', color: 0x10b981,
        description: 'Entangles nearby forest trees, providing a continuous infinite lumber harvest (+3.5 wood/s).',
        focus: 'Economic', perkSummary: '+3.5 Wood/s Infinite Tree Harvest'
    },
    189: {
        unitType: 189, faction: 'NightElves', fromAge: 1, toAge: 2,
        name: 'Moonmere Sanctuary', icon: 'sparkles', color: 0x38bdf8,
        description: 'Restores +12 HP/s and hero mana to all nearby friendly units in a 200px sacred pool aura.',
        focus: 'Religious', perkSummary: '+12 HP/s & Mana Regeneration Pool'
    },
    190: {
        unitType: 190, faction: 'NightElves', fromAge: 2, toAge: 3,
        name: 'Sanctuary of the Hunt', icon: 'target', color: 0x059669,
        description: 'Archers and Wardens gain +3 attack range and permanent invisibility while in brush/forest.',
        focus: 'Military', perkSummary: '+3 Archer Range & Bush Camouflage'
    },
    191: {
        unitType: 191, faction: 'NightElves', fromAge: 2, toAge: 3,
        name: 'Galewood Roost', icon: 'wind', color: 0x06b6d4,
        description: 'Reduces Thornwing Rider and Faerie Dragon aerial unit costs by 25%.',
        focus: 'Military', perkSummary: '-25% Aerial Unit Training Cost'
    },
    192: {
        unitType: 192, faction: 'NightElves', fromAge: 3, toAge: 4,
        name: 'Tree of Life Ascendancy', icon: 'trees', color: 0x047857,
        description: 'Can uproot itself into a colossal 5,200 HP mobile combat titan with siege ground slams.',
        focus: 'Military', perkSummary: '5,200 HP Mobile Combat Titan'
    },
    193: {
        unitType: 193, faction: 'NightElves', fromAge: 3, toAge: 4,
        name: 'Starfall Eclipse Spire', icon: 'sparkles', color: 0x818cf8,
        description: 'Periodically bombards attacking enemy units with lunar meteor strikes dealing 180 magic damage.',
        focus: 'Defensive', perkSummary: '180 Dmg Periodic Meteor Strikes'
    }
};

export class DynasticManager {
    public game: Game;

    // Victory Constants
    public readonly VICTORY_TIMER_MAX = 600; // 10 minutes
    private lastContestAlertSec: Float64Array = new Float64Array([-999, -999, -999]);

    constructor(game: Game) {
        this.game = game;
        this.initDynasties();
    }

    public initDynasties() {
        for (let f = 0; f < 4; f++) {
            DynasticAgeState.currentAge[f] = 1; // Start in Age I
            DynasticAgeState.ageUpInProgress[f] = 0;
            DynasticAgeState.ageUpProgress[f] = 0;
            DynasticAgeState.landmarkChoice1[f] = 0;
            DynasticAgeState.landmarkChoice2[f] = 0;
            DynasticAgeState.landmarkChoice3[f] = 0;
            DynasticAgeState.wonderEntityId[f] = -1;
            DynasticAgeState.wonderVictoryTimer[f] = 0;
            DynasticAgeState.sacredSitesHeld[f] = 0;
            DynasticAgeState.sacredSiteVictoryTimer[f] = 0;
        }

        // Initialize 3 Neutral Sacred Sites across the map
        const defaultPositions = [
            { x: 900, y: 900 },
            { x: 2048, y: 1536 },
            { x: 3100, y: 2200 }
        ];

        for (let s = 0; s < 3; s++) {
            SacredSiteState.x[s] = defaultPositions[s].x;
            SacredSiteState.y[s] = defaultPositions[s].y;
            SacredSiteState.controllingFaction[s] = -1; // Neutral
            SacredSiteState.captureProgress[s] = 0;
            SacredSiteState.capturingFaction[s] = -1;
            this.lastContestAlertSec[s] = -999;
        }
    }

    public getAgeName(age: number): string {
        switch (age) {
            case 1: return 'Age I (Discovery)';
            case 2: return 'Age II (Feudal)';
            case 3: return 'Age III (Castle)';
            case 4: return 'Age IV (Imperial)';
            default: return `Age ${age}`;
        }
    }

    public getAgeUpCost(targetAge: number): { food: number; gold: number; wood: number; stone: number } {
        if (targetAge === 2) return { food: 400, gold: 200, wood: 0, stone: 0 };
        if (targetAge === 3) return { food: 1200, gold: 600, wood: 0, stone: 0 };
        if (targetAge === 4) return { food: 2400, gold: 1200, wood: 0, stone: 0 };
        return { food: 0, gold: 0, wood: 0, stone: 0 };
    }

    public getWonderCost(): { food: number; gold: number; wood: number; stone: number } {
        return { food: 0, gold: 3000, wood: 3000, stone: 3000 };
    }

    public canAffordAgeUp(faction: number, targetAge: number): boolean {
        const cost = this.getAgeUpCost(targetAge);
        if (faction === 0 || this.game.isMultiplayer) {
            return this.game.canAffordFor(faction, { food: cost.food, gold: cost.gold });
        }
        return true;
    }

    public canAffordWonder(faction: number): boolean {
        const cost = this.getWonderCost();
        if (faction === 0 || this.game.isMultiplayer) {
            return this.game.canAffordFor(faction, { gold: cost.gold, wood: cost.wood, stone: cost.stone });
        }
        return true;
    }

    public getLandmarkChoicesForFaction(factionName: 'Humans' | 'Orcs' | 'Undead' | 'NightElves', targetAge: number): LandmarkDef[] {
        return Object.values(LANDMARK_DATABASE).filter(
            l => l.faction === factionName && l.toAge === targetAge
        );
    }

    public getActiveLandmarks(faction: number): LandmarkDef[] {
        const list: LandmarkDef[] = [];
        const ids = [
            DynasticAgeState.landmarkChoice1[faction],
            DynasticAgeState.landmarkChoice2[faction],
            DynasticAgeState.landmarkChoice3[faction],
        ];
        for (const id of ids) {
            if (id && LANDMARK_DATABASE[id]) list.push(LANDMARK_DATABASE[id]);
        }
        return list;
    }

    /** Returns market/caravan trade profit bonus fraction (e.g. 0.15 for Chamber of Commerce). */
    public getTradeMarginBonus(faction: number): number {
        return DynasticAgeState.landmarkChoice1[faction] === 170 ? 0.15 : 0;
    }

    /**
     * Lockstep-safe Age Advancement with an Asymmetrical Landmark.
     * Validates cost, spawns the Landmark structure near the faction's base,
     * records replay/alert telemetry, and completes the Age transition.
     */
    public advanceAgeWithLandmark(faction: number, landmarkType: number): boolean {
        const currentAge = DynasticAgeState.currentAge[faction] || 1;
        if (currentAge >= 4) return false;
        const targetAge = currentAge + 1;
        const lDef = LANDMARK_DATABASE[landmarkType];
        if (!lDef || lDef.toAge !== targetAge) return false;

        const cost = this.getAgeUpCost(targetAge);
        if (!this.game.spendFor(faction, { food: cost.food, gold: cost.gold })) return false;

        const basePos = faction === 0
            ? this.game.mapManager?.playerBase ?? { x: 240, y: 240 }
            : this.game.mapManager?.enemyBase ?? { x: 1800, y: 1200 };
        const lx = basePos.x + (targetAge === 2 ? -90 : (targetAge === 3 ? 90 : 0));
        const ly = basePos.y + (targetAge === 4 ? 90 : -70);

        const lid = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType
        );
        if (lid !== -1) {
            Transform.x[lid] = lx;
            Transform.y[lid] = ly;
            Transform.prevX[lid] = lx;
            Transform.prevY[lid] = ly;
            Faction[lid] = faction;
            Render.radius[lid] = 30;
            Render.color[lid] = lDef.color || 0xfbbf24;
            UnitType[lid] = lDef.unitType;
            Combat.hp[lid] = 2500;
            Combat.maxHp[lid] = 2500;
        }

        this.completeAgeUp(faction, targetAge, landmarkType, lx, ly);
        return true;
    }

    /**
     * Lockstep-safe Monumental Wonder construction in Age IV.
     */
    public constructWonder(faction: number): boolean {
        const currentAge = DynasticAgeState.currentAge[faction] || 1;
        if (currentAge < 4) return false;
        const existingId = DynasticAgeState.wonderEntityId[faction];
        if (existingId !== -1 && Masks[existingId] !== 0 && Combat.hp[existingId] > 0) return false;

        const cost = this.getWonderCost();
        if (!this.game.spendFor(faction, { gold: cost.gold, wood: cost.wood, stone: cost.stone })) return false;

        const basePos = faction === 0
            ? this.game.mapManager?.playerBase ?? { x: 240, y: 240 }
            : this.game.mapManager?.enemyBase ?? { x: 1800, y: 1200 };
        const wx = basePos.x + (faction === 0 ? 120 : -120);
        const wy = basePos.y;

        const wid = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType
        );
        if (wid === -1) return false;

        Transform.x[wid] = wx;
        Transform.y[wid] = wy;
        Transform.prevX[wid] = wx;
        Transform.prevY[wid] = wy;
        Faction[wid] = faction;
        Render.radius[wid] = 45;
        Render.color[wid] = 0xf59e0b;
        UnitType[wid] = 194;
        Combat.hp[wid] = 6000;
        Combat.maxHp[wid] = 6000;
        DynasticAgeState.wonderEntityId[faction] = wid;

        this.game.audio?.playSpatial?.('build', wx, wy, 0, 0);
        const isLocal = faction === (this.game.localPlayerIndex ?? 0);
        if ((this.game as any).alerts?.push) {
            (this.game as any).alerts.push({
                category: 'objective',
                priority: 'critical',
                title: isLocal ? 'Monumental Wonder Constructed!' : 'Enemy Constructed a Wonder!',
                detail: isLocal
                    ? 'Defend your Wonder for 10:00 to claim Dynastic Victory'
                    : 'Destroy the enemy Wonder before the 10:00 countdown ends',
                x: wx,
                y: wy,
                gameTimeSec: this.game.gameTime || 0,
            });
            this.game.renderManager?.addMinimapPing?.(wx, wy, 0xf59e0b, 3.0);
        }
        return true;
    }

    public completeAgeUp(faction: number, targetAge: number, landmarkType: number, lx?: number, ly?: number) {
        DynasticAgeState.currentAge[faction] = targetAge;
        DynasticAgeState.ageUpInProgress[faction] = 0;
        DynasticAgeState.ageUpProgress[faction] = 0;

        if (targetAge === 2) DynasticAgeState.landmarkChoice1[faction] = landmarkType;
        else if (targetAge === 3) DynasticAgeState.landmarkChoice2[faction] = landmarkType;
        else if (targetAge === 4) DynasticAgeState.landmarkChoice3[faction] = landmarkType;

        const lDef = LANDMARK_DATABASE[landmarkType];
        const lName = lDef ? lDef.name : 'Great Landmark';
        const px = lx ?? this.game.camera?.x ?? 0;
        const py = ly ?? this.game.camera?.y ?? 0;

        this.game.renderManager?.spawnDamageText?.(
            px, py - 40,
            `🌟 ADVANCED TO ${this.getAgeName(targetAge).toUpperCase()}! (${lName})`,
            false, 0xfbbf24
        );
        this.game.audio?.playAgeUpFanfare?.();

        const isLocal = faction === (this.game.localPlayerIndex ?? 0);
        if ((this.game as any).alerts?.push) {
            (this.game as any).alerts.push({
                category: 'upgrade',
                priority: 'high',
                title: isLocal
                    ? `Advanced to ${this.getAgeName(targetAge)}`
                    : `Rival Reached ${this.getAgeName(targetAge)}`,
                detail: lDef ? `${lDef.name}: ${lDef.perkSummary}` : lName,
                x: px,
                y: py,
                gameTimeSec: this.game.gameTime || 0,
            });
            this.game.renderManager?.addMinimapPing?.(px, py, 0xfbbf24, 2.4);
        }

        this.game.replayManager?.recordCombatEvent?.({
            timestampMs: Math.round((this.game.gameTime || 0) * 1000),
            turn: this.game.lockstepController?.currentTurn ?? 0,
            kind: 'objective',
            faction,
            x: px,
            y: py,
            summary: `${faction === 0 ? 'Player' : 'Enemy'} reached ${this.getAgeName(targetAge)}`,
            detail: lDef ? `${lDef.name} (${lDef.perkSummary})` : lName,
        });
    }

    public update(dt: number) {
        // 1. Update Age-Up Progress
        for (let f = 0; f < 4; f++) {
            if (DynasticAgeState.ageUpInProgress[f] === 1) {
                DynasticAgeState.ageUpProgress[f] += dt * 10; // ~10 seconds to build
                if (DynasticAgeState.ageUpProgress[f] >= 100) {
                    const nextAge = DynasticAgeState.currentAge[f] + 1;
                    const choice = nextAge === 2 ? DynasticAgeState.landmarkChoice1[f] : (nextAge === 3 ? DynasticAgeState.landmarkChoice2[f] : DynasticAgeState.landmarkChoice3[f]);
                    this.completeAgeUp(f, nextAge, choice);
                }
            }
        }

        // 2. Update Sacred Sites Capture Mechanics
        const captureRadius = 70;
        const captureRadiusSq = captureRadius * captureRadius;

        for (let s = 0; s < 3; s++) {
            const sx = SacredSiteState.x[s];
            const sy = SacredSiteState.y[s];

            const factionCounts = [0, 0, 0, 0];
            const activeCount = ActiveEntities.count;
            const activeDense = ActiveEntities.dense;
            for (let k = 0; k < activeCount; k++) {
                const i = activeDense[k];
                if ((Masks[i] & ComponentMask.Transform) !== 0 && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0) {
                    const dx = Transform.x[i] - sx;
                    const dy = Transform.y[i] - sy;
                    if (dx * dx + dy * dy <= captureRadiusSq) {
                        const fac = Faction[i];
                        if (fac >= 0 && fac < 4) factionCounts[fac]++;
                    }
                }
            }

            // Determine if single faction is dominating
            let dominantFaction = -1;
            let totalPresent = 0;
            for (let f = 0; f < 4; f++) {
                if (factionCounts[f] > 0) {
                    totalPresent++;
                    dominantFaction = f;
                }
            }

            if (totalPresent === 1 && dominantFaction !== -1) {
                if (SacredSiteState.controllingFaction[s] !== dominantFaction) {
                    const prevProgress = SacredSiteState.captureProgress[s];
                    SacredSiteState.capturingFaction[s] = dominantFaction;
                    SacredSiteState.captureProgress[s] += dt;

                    // Early warning alert when enemy begins contesting a player-held or neutral objective
                    if (
                        dominantFaction !== 0 &&
                        prevProgress < 1.2 &&
                        SacredSiteState.captureProgress[s] >= 1.2 &&
                        this.game.gameTime - this.lastContestAlertSec[s] >= 22 &&
                        (this.game as any).alerts?.push
                    ) {
                        this.lastContestAlertSec[s] = this.game.gameTime;
                        const objDef = SKIRMISH_OBJECTIVES[s];
                        const objName = objDef ? objDef.name : `Sacred Site ${s + 1}`;
                        const wasPlayerHeld = SacredSiteState.controllingFaction[s] === 0;
                        (this.game as any).alerts.push({
                            category: 'objective',
                            priority: wasPlayerHeld ? 'critical' : 'normal',
                            title: wasPlayerHeld ? `${objName} Under Raid!` : `Enemy Capturing ${objName}`,
                            detail: wasPlayerHeld
                                ? 'Enemy raiders contesting your site — click to defend'
                                : (objDef ? objDef.buffLabel : 'Click to intercept raiders'),
                            x: sx,
                            y: sy,
                            gameTimeSec: this.game.gameTime,
                        });
                        this.game.renderManager?.addMinimapPing(sx, sy, wasPlayerHeld ? 0xef4444 : 0xf97316, 2.4);
                    }

                    if (SacredSiteState.captureProgress[s] >= 15.0) { // 15s to capture
                        SacredSiteState.controllingFaction[s] = dominantFaction;
                        SacredSiteState.captureProgress[s] = 0;
                        const objDef = SKIRMISH_OBJECTIVES[s];
                        const objName = objDef ? objDef.name : `Sacred Site ${s + 1}`;
                        const objLabel = objDef ? `${objDef.name} (${objDef.buffLabel})` : `Sacred Site ${s + 1}`;
                        (this.game as any).matchAnalytics?.recordObjectiveCaptured?.(dominantFaction);
                        this.game.replayManager?.recordCombatEvent({
                            timestampMs: Math.round(this.game.gameTime * 1000),
                            turn: this.game.lockstepController?.currentTurn ?? 0,
                            kind: 'objective',
                            faction: dominantFaction,
                            x: sx,
                            y: sy,
                            summary: `${dominantFaction === 0 ? 'Player' : 'Enemy'} captured ${objName}`,
                            detail: objDef ? objDef.buffLabel : 'Strategic objective secured',
                        });
                        this.game.renderManager.spawnDamageText(sx, sy - 30, `🚩 ${objLabel} CAPTURED!`, false, objDef ? objDef.accentColor : 0xfbbf24);
                        if ((this.game as any).alerts?.push) {
                            const isPlayer = dominantFaction === 0;
                            (this.game as any).alerts.push({
                                category: 'objective',
                                title: isPlayer
                                    ? `${objDef ? objDef.name : 'Objective'} Secured`
                                    : `${objDef ? objDef.name : 'Objective'} Lost`,
                                detail: objDef ? objDef.buffLabel : 'Strategic objective changed hands',
                                x: sx,
                                y: sy,
                                gameTimeSec: this.game.gameTime,
                            });
                            this.game.renderManager?.addMinimapPing(sx, sy, isPlayer ? 0x38bdf8 : 0xf97316, 2.2);
                        }
                        this.game.audio.playSpatial('alert', sx, sy, 0, 0);
                    }
                }
            } else if (totalPresent === 0) {
                // Decay capture progress if abandoned
                if (SacredSiteState.captureProgress[s] > 0) {
                    SacredSiteState.captureProgress[s] = Math.max(0, SacredSiteState.captureProgress[s] - dt * 0.5);
                }
            }
        }

        // Count held sacred sites per faction
        for (let f = 0; f < 4; f++) {
            let held = 0;
            for (let s = 0; s < 3; s++) {
                if (SacredSiteState.controllingFaction[s] === f) held++;
            }
            DynasticAgeState.sacredSitesHeld[f] = held;

            if (held === 3) {
                if (DynasticAgeState.sacredSiteVictoryTimer[f] <= 0) {
                    DynasticAgeState.sacredSiteVictoryTimer[f] = this.VICTORY_TIMER_MAX;
                    this.game.renderManager.spawnDamageText(this.game.camera.x, this.game.camera.y - 30, `⚠️ ALL 3 SACRED SITES HELD! 10-Min Victory Countdown!`, false, 0xf59e0b);
                } else {
                    DynasticAgeState.sacredSiteVictoryTimer[f] -= dt;
                    if (DynasticAgeState.sacredSiteVictoryTimer[f] <= 0) {
                        // FACTION WINS VIA SACRED SITES!
                        if (f === 0) {
                            this.game.renderManager.spawnDamageText(this.game.camera.x, this.game.camera.y - 50, `🏆 VICTORY! SACRED SITES DOMINANCE ACHIEVED!`, false, 0x22c55e);
                        } else {
                            this.game.onGameOver(0);
                        }
                    }
                }
            } else {
                DynasticAgeState.sacredSiteVictoryTimer[f] = 0;
            }
        }

        // 3. Update Wonder Victory Timers
        for (let f = 0; f < 4; f++) {
            const wId = DynasticAgeState.wonderEntityId[f];
            if (wId !== -1 && Masks[wId] !== 0 && Combat.hp[wId] > 0) {
                if (DynasticAgeState.wonderVictoryTimer[f] <= 0) {
                    DynasticAgeState.wonderVictoryTimer[f] = this.VICTORY_TIMER_MAX;
                    this.game.renderManager.spawnDamageText(Transform.x[wId], Transform.y[wId] - 40, `🏛️ MONUMENTAL WONDER COMPLETED! 10-Min Victory Countdown!`, false, 0xf59e0b);
                } else {
                    DynasticAgeState.wonderVictoryTimer[f] -= dt;
                    if (DynasticAgeState.wonderVictoryTimer[f] <= 0) {
                        // FACTION WINS VIA WONDER!
                        if (f === 0) {
                            this.game.renderManager.spawnDamageText(this.game.camera.x, this.game.camera.y - 50, `🏆 VICTORY! MONUMENTAL WONDER DEFENDED!`, false, 0x22c55e);
                        } else {
                            this.game.onGameOver(0);
                        }
                    }
                }
            } else {
                DynasticAgeState.wonderVictoryTimer[f] = 0;
                DynasticAgeState.wonderEntityId[f] = -1;
            }
        }

        // 4. Update Landmark Passive Income & Global Perks
        // Player (Faction 0)
        const l1 = DynasticAgeState.landmarkChoice1[0];
        const l2 = DynasticAgeState.landmarkChoice2[0];
        const l3 = DynasticAgeState.landmarkChoice3[0];

        // Chamber of Commerce (170): +2.0 Gold/s
        if (l1 === 170) this.game.resources += 2.0 * dt;
        // Grove of the Ancients (188): +3.5 Wood/s
        if (l1 === 188) this.game.wood += 3.5 * dt;
        // Great Beast Pit (177) or Burgrave (173): +2.0 Food/s
        if (l1 === 177 || l2 === 173) this.game.food += 2.0 * dt;
        // Grand Guild Cathedral (175): +15 Favor/s
        if (l3 === 175) this.game.favor = Math.min(500, (this.game.favor || 0) + 15 * dt);

        // 5. Capturable Mid-Map Skirmish Objective Buffs (Aether Shrine, Supply Depot, War Relic Tower)
        const playerObj = getFactionObjectiveBonuses(SacredSiteState.controllingFaction, 0);
        if (playerObj.favorPerSec > 0) {
            this.game.favor = Math.min(500, (this.game.favor || 0) + playerObj.favorPerSec * dt);
        }
        if (playerObj.goldPerSec > 0) {
            this.game.resources += playerObj.goldPerSec * dt;
        }
        if (playerObj.foodPerSec > 0) {
            this.game.food += playerObj.foodPerSec * dt;
        }
        const aiObj = getFactionObjectiveBonuses(SacredSiteState.controllingFaction, 1);
        if (aiObj.goldPerSec > 0) {
            this.game.aiResources += aiObj.goldPerSec * dt;
        }
        if (aiObj.foodPerSec > 0 && (this.game as any).aiFood !== undefined) {
            (this.game as any).aiFood += aiObj.foodPerSec * dt;
        }
    }
}
