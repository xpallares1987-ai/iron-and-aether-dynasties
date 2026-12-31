import {
    ActiveEntities,
    Combat,
    ComponentMask,
    Masks,
    Transform,
    UnitLayer,
    UnitType,
    WorldBossSlayerBuff,
    WorldBossState,
} from '../ecs/Components';

export interface BossTelegraphSpec {
    telegraphType: 1 | 2 | 3;
    abilityName: string;
    enragedAbilityName: string;
    hazardType: 'magma' | 'whirlpool' | 'void_rift';
    hazardLabel: string;
    dodgeHint: string;
    primaryColor: number;
    cssColor: string;
    accentColor: number;
    baseRadius: number;
    enragedRadius: number;
    baseWindup: number;
    enragedWindup: number;
    baseCooldown: number;
    enragedCooldown: number;
    baseDamage: number;
    enragedDamage: number;
}

export interface WorldBossProfile {
    unitType: number;
    name: string;
    epithet: string;
    layer: 0 | 1;
    themeColor: string;
    phase2Label: string;
    phase3Label: string;
    telegraph: BossTelegraphSpec;
}

export interface ActiveBossTelegraphSnapshot {
    abilityName: string;
    hazardLabel: string;
    dodgeHint: string;
    remaining: number;
    duration: number;
    progress: number;
    x: number;
    y: number;
    radius: number;
    primaryColor: number;
    cssColor: string;
    telegraphType: number;
}

export interface BossEncounterSnapshot {
    entityId: number;
    unitType: number;
    name: string;
    epithet: string;
    themeColor: string;
    hp: number;
    maxHp: number;
    hpPct: number;
    phase: 1 | 2 | 3;
    phaseLabel: string;
    isEnraged: boolean;
    isUntargetable: boolean;
    transitionRemaining: number;
    worldX: number;
    worldY: number;
    layer: number;
    activeTelegraph: ActiveBossTelegraphSnapshot | null;
}

export interface BossEncounterHudState {
    encounters: BossEncounterSnapshot[];
    slayerBuffRemaining: number;
}

export const WORLD_BOSS_PROFILES: Record<number, WorldBossProfile> = {
    155: {
        unitType: 155,
        name: 'Pyre-Lord Ignis',
        epithet: 'Molten Sovereign',
        layer: 0,
        themeColor: '#ef4444',
        phase2Label: 'Airborne Cinder Surge',
        phase3Label: 'Enraged Bloodlust',
        telegraph: {
            telegraphType: 1,
            abilityName: 'Inferno Meteor',
            enragedAbilityName: 'Cataclysm Breath',
            hazardType: 'magma',
            hazardLabel: 'Magma Pool',
            dodgeHint: 'Evacuate blast zone before impact',
            primaryColor: 0xef4444,
            cssColor: '#ef4444',
            accentColor: 0xfbbf24,
            baseRadius: 110,
            enragedRadius: 138,
            baseWindup: 2.0,
            enragedWindup: 1.65,
            baseCooldown: 8.0,
            enragedCooldown: 5.8,
            baseDamage: 140,
            enragedDamage: 185,
        },
    },
    156: {
        unitType: 156,
        name: 'Abyssal Kraken',
        epithet: 'Tidebreaker Leviathan',
        layer: 0,
        themeColor: '#06b6d4',
        phase2Label: 'Submerged Tentacle Surge',
        phase3Label: 'Abyssal Frenzy',
        telegraph: {
            telegraphType: 2,
            abilityName: 'Crushing Maelstrom',
            enragedAbilityName: 'Abyssal Collapse',
            hazardType: 'whirlpool',
            hazardLabel: 'Whirlpool',
            dodgeHint: 'Disperse troops from tidal vortex',
            primaryColor: 0x06b6d4,
            cssColor: '#06b6d4',
            accentColor: 0xbae6fd,
            baseRadius: 115,
            enragedRadius: 142,
            baseWindup: 2.0,
            enragedWindup: 1.7,
            baseCooldown: 8.0,
            enragedCooldown: 6.0,
            baseDamage: 140,
            enragedDamage: 180,
        },
    },
    157: {
        unitType: 157,
        name: "Xal'Keth",
        epithet: 'Void Sovereign',
        layer: 1,
        themeColor: '#a855f7',
        phase2Label: 'Void Shift & Swarm',
        phase3Label: 'Oblivion Enrage',
        telegraph: {
            telegraphType: 3,
            abilityName: 'Void Rift',
            enragedAbilityName: 'Oblivion Cascade',
            hazardType: 'void_rift',
            hazardLabel: 'Void Rift',
            dodgeHint: 'Sidestep rift fissure before collapse',
            primaryColor: 0xa855f7,
            cssColor: '#a855f7',
            accentColor: 0xe9d5ff,
            baseRadius: 115,
            enragedRadius: 145,
            baseWindup: 2.0,
            enragedWindup: 1.65,
            baseCooldown: 8.0,
            enragedCooldown: 5.8,
            baseDamage: 145,
            enragedDamage: 195,
        },
    },
};

export function getWorldBossProfile(unitType: number): WorldBossProfile {
    return WORLD_BOSS_PROFILES[unitType] ?? WORLD_BOSS_PROFILES[155];
}

export function getTelegraphDurationForBoss(unitType: number, isEnraged: boolean): number {
    const profile = getWorldBossProfile(unitType);
    return isEnraged ? profile.telegraph.enragedWindup : profile.telegraph.baseWindup;
}

export function getTelegraphRadiusForBoss(unitType: number, isEnraged: boolean): number {
    const profile = getWorldBossProfile(unitType);
    return isEnraged ? profile.telegraph.enragedRadius : profile.telegraph.baseRadius;
}

export function getTelegraphCooldownForBoss(unitType: number, isEnraged: boolean): number {
    const profile = getWorldBossProfile(unitType);
    return isEnraged ? profile.telegraph.enragedCooldown : profile.telegraph.baseCooldown;
}

export function getTelegraphDamageForBoss(unitType: number, isEnraged: boolean): number {
    const profile = getWorldBossProfile(unitType);
    return isEnraged ? profile.telegraph.enragedDamage : profile.telegraph.baseDamage;
}

/**
 * Collects all living World Bosses for the Boss Encounter & Telegraph HUD.
 * Prioritizes bosses on the active view layer and bosses currently telegraphing or damaged.
 */
export function collectActiveBossEncounters(
    localFaction: number = 0,
    currentViewLayer: number = 0,
): BossEncounterHudState {
    const encounters: BossEncounterSnapshot[] = [];
    const count = ActiveEntities.count;
    const dense = ActiveEntities.dense;

    for (let k = 0; k < count; k++) {
        const id = dense[k];
        if (WorldBossState.isWorldBoss[id] !== 1) continue;
        if ((Masks[id] & ComponentMask.Combat) === 0 || Combat.hp[id] <= 0) continue;

        const ut = UnitType[id];
        const profile = getWorldBossProfile(ut);
        const hp = Math.max(0, Combat.hp[id]);
        const maxHp = Math.max(1, Combat.maxHp[id] || 1);
        const hpPct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
        const rawPhase = WorldBossState.phase[id] || 1;
        const phase: 1 | 2 | 3 = rawPhase >= 3 ? 3 : (rawPhase === 2 ? 2 : 1);
        const isEnraged = WorldBossState.isEnraged[id] === 1;
        const transitionRemaining = Math.max(0, WorldBossState.transitionTimer[id] || 0);
        const isUntargetable = transitionRemaining > 0;

        let phaseLabel = 'Phase 1 · Awakening';
        if (isUntargetable) {
            phaseLabel = `Phase ${phase} · ${profile.phase2Label} (${Math.ceil(transitionRemaining)}s)`;
        } else if (phase === 3 || isEnraged) {
            phaseLabel = `Phase 3 · ${profile.phase3Label}`;
        } else if (phase === 2) {
            phaseLabel = `Phase 2 · Escalation`;
        }

        const tTimer = WorldBossState.telegraphTimer[id] || 0;
        let activeTelegraph: ActiveBossTelegraphSnapshot | null = null;
        if (tTimer > 0) {
            const duration = getTelegraphDurationForBoss(ut, isEnraged);
            const clampedRem = Math.max(0, tTimer);
            const progress = Math.max(0, Math.min(1, 1 - clampedRem / Math.max(0.1, duration)));
            activeTelegraph = {
                abilityName: isEnraged ? profile.telegraph.enragedAbilityName : profile.telegraph.abilityName,
                hazardLabel: profile.telegraph.hazardLabel,
                dodgeHint: profile.telegraph.dodgeHint,
                remaining: clampedRem,
                duration,
                progress,
                x: WorldBossState.telegraphX[id],
                y: WorldBossState.telegraphY[id],
                radius: WorldBossState.telegraphRadius[id] || getTelegraphRadiusForBoss(ut, isEnraged),
                primaryColor: profile.telegraph.primaryColor,
                cssColor: profile.telegraph.cssColor,
                telegraphType: WorldBossState.telegraphType[id] || profile.telegraph.telegraphType,
            };
        }

        encounters.push({
            entityId: id,
            unitType: ut,
            name: profile.name,
            epithet: profile.epithet,
            themeColor: profile.themeColor,
            hp,
            maxHp,
            hpPct,
            phase,
            phaseLabel,
            isEnraged,
            isUntargetable,
            transitionRemaining,
            worldX: Transform.x[id],
            worldY: Transform.y[id],
            layer: UnitLayer[id] || 0,
            activeTelegraph,
        });
    }

    // Sort priority: active telegraph first -> same view layer -> lower HP% (actively fought)
    encounters.sort((a, b) => {
        const aTel = a.activeTelegraph ? 1 : 0;
        const bTel = b.activeTelegraph ? 1 : 0;
        if (aTel !== bTel) return bTel - aTel;
        const aLayer = a.layer === currentViewLayer ? 1 : 0;
        const bLayer = b.layer === currentViewLayer ? 1 : 0;
        if (aLayer !== bLayer) return bLayer - aLayer;
        return a.hpPct - b.hpPct;
    });

    const slayerBuffRemaining = localFaction === 0
        ? Math.max(0, WorldBossSlayerBuff.playerSlayerTimer || 0)
        : Math.max(0, WorldBossSlayerBuff.aiSlayerTimer || 0);

    return {
        encounters,
        slayerBuffRemaining,
    };
}
