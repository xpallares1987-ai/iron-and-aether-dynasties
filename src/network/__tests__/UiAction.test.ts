import { afterEach, describe, expect, it, vi } from 'vitest';
import { LockstepController } from '../LockstepController';
import { Combat, ComponentMask, Faction, Masks, Transform, UnitType } from '../../ecs/Components';
import type { Game } from '../../Game';
import type { ReplayManager } from '../../replay/ReplayManager';
import type { NetworkCommand } from '../NetworkTypes';
import { UI_ACTIONS, type UiActionSpec } from '../UiActionRegistry';

const HOST_UNIT = 20;
const GUEST_UNIT = 21;
const TAVERN = 22;
const ENEMY = 23;
const USED = [HOST_UNIT, GUEST_UNIT, TAVERN, ENEMY];

function makeController() {
    const game = {
        resources: 1000, wood: 1000, stone: 1000, food: 1000,
        aiResources: 1000, aiWood: 1000, aiStone: 1000, aiFood: 1000,
        localPlayerIndex: 0,
        audio: { playSpatial: vi.fn() },
        combatManager: {
            toggleAutoCast: vi.fn(), hireMercenary: vi.fn(), castSoulDrain: vi.fn(),
            spawnCaskwarden: vi.fn(), repairBridge: vi.fn(), researchEspionageTech: vi.fn(),
            proposeNonAggressionPact: vi.fn(), sendDiplomaticGift: vi.fn(),
            payExtortionTribute: vi.fn(),
        },
        heroManager: { getFallenHeroes: vi.fn(() => [{ id: 'hero-a' }]), cancelRevive: vi.fn() },
        economyManager: { sendTribute: vi.fn() },
    };
    const controller = new LockstepController(game as unknown as Game, { isRecording: false, recordTurn: vi.fn() } as unknown as ReplayManager);
    const run = (partial: Partial<NetworkCommand>) =>
        (controller as any).executeCommand({ type: 'UI_ACTION', playerIndex: 1, timestamp: 1, ...partial });
    return { game, run };
}

function place(id: number, faction: number, type: number, hp = 100) {
    Masks[id] = ComponentMask.Transform | ComponentMask.Faction | ComponentMask.Combat;
    Faction[id] = faction; UnitType[id] = type; Combat.hp[id] = hp;
    Transform.x[id] = 100; Transform.y[id] = 100;
}

afterEach(() => {
    for (const id of USED) { Masks[id] = 0; Faction[id] = 0; UnitType[id] = 0; Combat.hp[id] = 0; }
    vi.restoreAllMocks();
});

describe('UI_ACTION', () => {
    it('ignores unknown and inherited action names', () => {
        const { run } = makeController();
        expect(() => run({ actionName: 'nope' })).not.toThrow();
        expect(() => run({ actionName: 'constructor' })).not.toThrow();
        expect(() => run({ actionName: '__proto__' })).not.toThrow();
    });

    it('runs an owned-actor action only for the issuer\'s own living unit', () => {
        const { game, run } = makeController();
        place(HOST_UNIT, 0, 6); place(GUEST_UNIT, 1, 6);
        const flag = 1 << 16;
        run({ actionName: 'toggleAutoCast', actorId: HOST_UNIT, value: flag });
        expect(game.combatManager.toggleAutoCast).not.toHaveBeenCalled();
        run({ actionName: 'toggleAutoCast', actorId: GUEST_UNIT, value: flag });
        expect(game.combatManager.toggleAutoCast).toHaveBeenCalledWith(GUEST_UNIT, flag);
        Combat.hp[GUEST_UNIT] = 0;
        run({ actionName: 'toggleAutoCast', actorId: GUEST_UNIT, value: flag });
        expect(game.combatManager.toggleAutoCast).toHaveBeenCalledTimes(1);
    });

    it('rejects values, params and actor types outside the registry entry', () => {
        const { game, run } = makeController();
        place(GUEST_UNIT, 1, 6); place(TAVERN, 3, 103);
        run({ actionName: 'toggleAutoCast', actorId: GUEST_UNIT, value: 12345 });
        run({ actionName: 'hireMercenary', actorId: TAVERN, value: 1 });
        run({ actionName: 'researchEspionageTech', param: 'freeGold' });
        UnitType[TAVERN] = 51;
        run({ actionName: 'hireMercenary', actorId: TAVERN, value: 99 });
        expect(game.combatManager.toggleAutoCast).not.toHaveBeenCalled();
        expect(game.combatManager.hireMercenary).not.toHaveBeenCalled();
        expect(game.combatManager.researchEspionageTech).not.toHaveBeenCalled();
    });

    it('passes the issuer\'s faction to neutral-building actions', () => {
        const { game, run } = makeController();
        place(TAVERN, 3, 103);
        run({ actionName: 'hireMercenary', actorId: TAVERN, value: 99 });
        expect(game.combatManager.hireMercenary).toHaveBeenCalledWith(TAVERN, 99, 1);
        place(TAVERN, 0, 107);
        run({ actionName: 'sendGoldTribute', actorId: TAVERN });
        expect(game.economyManager.sendTribute).not.toHaveBeenCalled(); // opponent's market
        run({ actionName: 'researchEspionageTech', param: 'spyNetwork' });
        expect(game.combatManager.researchEspionageTech).toHaveBeenCalledWith('spyNetwork', 1);
    });

    it('charges UI-side costs to the issuer\'s pool, and nothing when unaffordable', () => {
        const { game, run } = makeController();
        place(TAVERN, 3, 51);
        run({ actionName: 'hireCaskwarden', actorId: TAVERN });
        expect(game.combatManager.spawnCaskwarden).toHaveBeenCalledWith(1, 140, 140);
        expect(game.aiResources).toBe(500);
        expect(game.aiWood).toBe(900);
        expect(game.resources).toBe(1000);
        expect(game.audio.playSpatial).not.toHaveBeenCalled(); // remote player: no local sound
        game.aiResources = 100;
        run({ actionName: 'hireCaskwarden', actorId: TAVERN });
        expect(game.combatManager.spawnCaskwarden).toHaveBeenCalledTimes(1);
        expect(game.aiResources).toBe(100);
    });

    it('validates enemy targets and fallen-hero ownership', () => {
        const { game, run } = makeController();
        place(GUEST_UNIT, 1, 134); place(ENEMY, 1, 5);
        run({ actionName: 'castSoulDrain', actorId: GUEST_UNIT, targetEntityId: ENEMY });
        expect(game.combatManager.castSoulDrain).not.toHaveBeenCalled();
        Faction[ENEMY] = 0;
        run({ actionName: 'castSoulDrain', actorId: GUEST_UNIT, targetEntityId: ENEMY });
        expect(game.combatManager.castSoulDrain).toHaveBeenCalledWith(GUEST_UNIT, ENEMY);
        run({ actionName: 'cancelRevive', param: 'someone-else' });
        expect(game.heroManager.cancelRevive).not.toHaveBeenCalled();
        run({ actionName: 'cancelRevive', param: 'hero-a' });
        expect(game.heroManager.getFallenHeroes).toHaveBeenCalledWith(1);
        expect(game.heroManager.cancelRevive).toHaveBeenCalledWith('hero-a');
    });

    it('routes major diplomacy to the issuer, and extortion only to side 0', () => {
        const { game, run } = makeController();
        run({ actionName: 'proposeNonAggressionPact' });
        expect(game.combatManager.proposeNonAggressionPact).toHaveBeenCalledWith(1);
        run({ actionName: 'sendDiplomaticGift' });
        expect(game.combatManager.sendDiplomaticGift).toHaveBeenCalledWith(1, 0, 100);
        run({ actionName: 'payExtortionTribute' });
        expect(game.combatManager.payExtortionTribute).not.toHaveBeenCalled();
        run({ actionName: 'payExtortionTribute', playerIndex: 0 });
        expect(game.combatManager.payExtortionTribute).toHaveBeenCalledWith(0);
    });

    it('registers every action with a runner', () => {
        for (const spec of Object.values(UI_ACTIONS)) expect(typeof spec.run).toBe('function');
    });
});

/**
 * Every registered action, exercised through the executor with a recording
 * mock game: a legitimate command-card invocation must reach the manager,
 * and each validation the registry entry declares (actor type and owner,
 * target rule and type, range, map bounds, value/param allowlists,
 * cooldown) must drop the forged variant before anything runs. The case
 * table is keyed by action name and asserted against the registry, so a
 * new action without a case here fails the suite.
 */
describe('UI_ACTION registry coverage (all actions)', () => {
    const ACTOR = 30;
    const TARGET = 31;
    const HUB = 32;
    const CHECK_METHODS = new Set(['isHero', 'getFallenHeroes', 'isUpgradeOption']);

    interface CaseOverrides {
        player?: number;
        actorType?: number;
        targetType?: number;
        value?: number;
        param?: string;
    }
    const OVERRIDES: Record<string, CaseOverrides> = {
        toggleAutoCast: { actorType: 6, value: 1 << 16 }, // Healer / Heal flag
        buyShopItem: { param: 'potion_health' },
        startRevive: { param: 'hero-a' },
        cancelRevive: { param: 'hero-a' },
        payExtortionTribute: { player: 0 },
        rejectExtortionTribute: { player: 0 },
        upgradeTdTower: { value: 201 },
        bribeEnemyUnit: { targetType: 0 }, // a fighter: not hero/building, maxHp 100
    };

    function makeRecordingGame() {
        const calls: string[] = [];
        const manager = (name: string) => new Proxy({}, {
            get: (_t, prop) => {
                if (typeof prop !== 'string') return undefined;
                return (..._args: unknown[]) => {
                    calls.push(`${name}.${prop}`);
                    if (prop === 'isHero' || prop === 'isUpgradeOption' || prop === 'addItem') return true;
                    if (prop === 'getFallenHeroes') return [{ id: 'hero-a' }];
                    if (prop.startsWith('spawn')) return -1;
                    return undefined;
                };
            },
        });
        const game: Record<string, unknown> = {
            resources: 100000, wood: 100000, stone: 100000, food: 100000,
            aiResources: 100000, aiWood: 100000, aiStone: 100000, aiFood: 100000,
            localPlayerIndex: 0, cols: 100, rows: 100, gameTime: 0,
            audio: manager('audio'),
            combatManager: manager('combatManager'),
            castleManager: manager('castleManager'),
            heroManager: manager('heroManager'),
            tdManager: manager('tdManager'),
            economyManager: manager('economyManager'),
            superweaponManager: manager('superweaponManager'),
            tacticalCoverManager: manager('tacticalCoverManager'),
            navalManager: manager('navalManager'),
        };
        const controller = new LockstepController(
            game as unknown as Game,
            { isRecording: false, recordTurn: vi.fn() } as unknown as ReplayManager,
        );
        const runCalls = () => calls.filter(c => !CHECK_METHODS.has(c.split('.')[1]));
        return { game, controller, runCalls };
    }

    function placeAt(id: number, faction: number, type: number, x = 100, y = 100) {
        Masks[id] = ComponentMask.Transform | ComponentMask.Faction | ComponentMask.Combat;
        Faction[id] = faction; UnitType[id] = type;
        Combat.hp[id] = 100; Combat.maxHp[id] = 100;
        Transform.x[id] = x; Transform.y[id] = y;
    }

    /** A legitimate invocation of `name`, with `mutate` forging one aspect. */
    function invoke(name: string, mutate?: (cmd: Record<string, unknown>) => void) {
        const spec: UiActionSpec = UI_ACTIONS[name as keyof typeof UI_ACTIONS];
        const over = OVERRIDES[name] ?? {};
        const player = over.player ?? 1;
        const { game, controller, runCalls } = makeRecordingGame();
        if (spec.actor !== 'none') {
            placeAt(ACTOR, spec.actor === 'usable' ? 3 : player, over.actorType ?? spec.actorTypes?.[0] ?? 0);
        }
        if (spec.target) {
            const faction = spec.target === 'ally' ? player : spec.target === 'enemy' ? 1 - player : 3;
            placeAt(TARGET, faction, over.targetType ?? spec.targetTypes?.[0] ?? 5, 150, 100);
        }
        placeAt(HUB, player, 107, 400, 400); // trade hub for dispatchCaravan
        const cmd: Record<string, unknown> = {
            type: 'UI_ACTION', playerIndex: player, timestamp: 1, actionName: name,
            actorId: ACTOR, targetEntityId: TARGET, targetX: 150, targetY: 100,
            value: over.value ?? spec.values?.[0] ?? 0,
            param: over.param ?? spec.params?.[0] ?? '',
        };
        mutate?.(cmd);
        const execute = () => (controller as any).executeCommand(cmd);
        return { game, execute, runCalls, spec };
    }

    afterEach(() => {
        for (const id of [ACTOR, TARGET, HUB]) {
            Masks[id] = 0; Faction[id] = 0; UnitType[id] = 0; Combat.hp[id] = 0; Combat.maxHp[id] = 0;
        }
    });

    it('has a case for every registered action', () => {
        expect(Object.keys(UI_ACTIONS)).toHaveLength(98);
        for (const name of Object.keys(OVERRIDES)) expect(name in UI_ACTIONS).toBe(true);
    });

    it.each(Object.keys(UI_ACTIONS))('%s: legitimate invocation runs', (name) => {
        const { execute, runCalls } = invoke(name);
        execute();
        expect(runCalls().length).toBeGreaterThan(0);
    });

    it.each(Object.keys(UI_ACTIONS))('%s: forged variants are dropped', (name) => {
        const spec: UiActionSpec = UI_ACTIONS[name as keyof typeof UI_ACTIONS];
        const dropped = (mutate: (cmd: Record<string, unknown>) => void) => {
            const { execute, runCalls } = invoke(name, mutate);
            execute();
            expect(runCalls()).toEqual([]);
        };
        // Non-finite value / non-string param never reach the manager.
        dropped(cmd => { cmd.value = Number.NaN; });
        dropped(cmd => { cmd.param = 123; });
        if (spec.actor !== 'none') {
            // Wrong actor type (a projectile is in no actorTypes list).
            dropped(() => { UnitType[ACTOR] = 3; });
            // Dead actor.
            dropped(() => { Combat.hp[ACTOR] = 0; });
            // Opponent's actor (for usable: not own and not neutral).
            dropped(cmd => { Faction[ACTOR] = 1 - (cmd.playerIndex as number); });
        }
        if (spec.target === 'enemy' || spec.target === 'ally') {
            dropped(cmd => { Faction[TARGET] = spec.target === 'enemy' ? (cmd.playerIndex as number) : 1 - (cmd.playerIndex as number); });
            dropped(() => { Combat.hp[TARGET] = 0; });
        }
        if (spec.targetTypes) dropped(() => { UnitType[TARGET] = 3; });
        if (spec.values) dropped(cmd => { cmd.value = 999999; });
        if (spec.params) dropped(cmd => { cmd.param = '__forged__'; });
        if (spec.point) {
            dropped(cmd => { cmd.targetX = -1; });
            dropped(cmd => { cmd.targetX = 2001; }); // map is 100x100 tiles of 20
            dropped(cmd => { cmd.targetY = Number.POSITIVE_INFINITY; });
            dropped(cmd => { cmd.targetX = Number.NaN; });
        }
        if (spec.range !== undefined) {
            // Aim across the map: inside the bounds, far outside the range.
            dropped(cmd => { cmd.targetX = 1900; Transform.x[TARGET] = 1900; });
        }
    });

    it.each(Object.keys(UI_ACTIONS).filter(n => (UI_ACTIONS[n as keyof typeof UI_ACTIONS] as UiActionSpec).cooldown !== undefined))(
        '%s: cooldown blocks an immediate repeat and opens after it elapses', (name) => {
            const { game, execute, runCalls, spec } = invoke(name);
            execute();
            const afterFirst = runCalls().length;
            expect(afterFirst).toBeGreaterThan(0);
            execute();
            expect(runCalls()).toHaveLength(afterFirst);
            (game as { gameTime: number }).gameTime += spec.cooldown!;
            execute();
            expect(runCalls().length).toBeGreaterThan(afterFirst);
        });
});

describe('UI_ACTION validation edges', () => {
    const ACTOR = 40;
    const TARGET = 41;
    const OTHER = 42;

    function setup() {
        const game = {
            resources: 1000, wood: 1000, stone: 1000, food: 1000,
            aiResources: 1000, aiWood: 1000, aiStone: 1000, aiFood: 1000,
            localPlayerIndex: 0, cols: 100, rows: 100, gameTime: 0,
            audio: { playSpatial: vi.fn() },
            combatManager: {
                toggleAutoCast: vi.fn(), castSoulDrain: vi.fn(), bribeEnemyUnit: vi.fn(),
                castFlamethrowerBarrage: vi.fn(), invokeCelestialWrath: vi.fn(),
            },
            heroManager: { getFallenHeroes: vi.fn(() => []), isHero: vi.fn(() => true) },
        };
        const controller = new LockstepController(game as unknown as Game, { isRecording: false, recordTurn: vi.fn() } as unknown as ReplayManager);
        const run = (partial: Partial<NetworkCommand>) =>
            (controller as any).executeCommand({ type: 'UI_ACTION', playerIndex: 1, timestamp: 1, ...partial });
        return { game, controller, run };
    }

    function placeAt(id: number, faction: number, type: number, x = 100, y = 100) {
        Masks[id] = ComponentMask.Transform | ComponentMask.Faction | ComponentMask.Combat;
        Faction[id] = faction; UnitType[id] = type; Combat.hp[id] = 100; Combat.maxHp[id] = 100;
        Transform.x[id] = x; Transform.y[id] = y;
    }

    afterEach(() => {
        for (const id of [ACTOR, TARGET, OTHER]) {
            Masks[id] = 0; Faction[id] = 0; UnitType[id] = 0; Combat.hp[id] = 0; Combat.maxHp[id] = 0;
        }
    });

    it('rejects auto-cast flags the actor type does not offer', () => {
        const { game, run } = setup();
        placeAt(ACTOR, 1, 6); // Healer offers Heal only
        run({ actionName: 'toggleAutoCast', actorId: ACTOR, value: 1 << 20 }); // Meteor
        expect(game.combatManager.toggleAutoCast).not.toHaveBeenCalled();
        run({ actionName: 'toggleAutoCast', actorId: ACTOR, value: 1 << 16 }); // Heal
        expect(game.combatManager.toggleAutoCast).toHaveBeenCalledTimes(1);
        placeAt(ACTOR, 1, 21); // Paladin does not offer Heal
        run({ actionName: 'toggleAutoCast', actorId: ACTOR, value: 1 << 16 });
        expect(game.combatManager.toggleAutoCast).toHaveBeenCalledTimes(1);
    });

    it('rejects bribery of heroes, buildings and units over 700 max HP', () => {
        const { game, run } = setup();
        placeAt(ACTOR, 1, 147);
        placeAt(TARGET, 0, 21, 150); // hero
        run({ actionName: 'bribeEnemyUnit', actorId: ACTOR, targetEntityId: TARGET });
        placeAt(TARGET, 0, 7, 150); // barracks
        run({ actionName: 'bribeEnemyUnit', actorId: ACTOR, targetEntityId: TARGET });
        placeAt(TARGET, 0, 0, 150);
        Combat.maxHp[TARGET] = 701;
        run({ actionName: 'bribeEnemyUnit', actorId: ACTOR, targetEntityId: TARGET });
        expect(game.combatManager.bribeEnemyUnit).not.toHaveBeenCalled();
        Combat.maxHp[TARGET] = 700;
        run({ actionName: 'bribeEnemyUnit', actorId: ACTOR, targetEntityId: TARGET });
        expect(game.combatManager.bribeEnemyUnit).toHaveBeenCalledTimes(1);
    });

    it('accepts a point on the map edge and fails closed with no map loaded', () => {
        const { game, run } = setup();
        run({ actionName: 'invokeCelestialWrath', targetX: 2000, targetY: 2000 });
        expect(game.combatManager.invokeCelestialWrath).toHaveBeenCalledTimes(1);
        game.cols = 0; game.rows = 0;
        run({ actionName: 'invokeCelestialWrath', targetX: 100, targetY: 100 });
        expect(game.combatManager.invokeCelestialWrath).toHaveBeenCalledTimes(1);
    });

    it('accepts a target exactly at range and rejects one step beyond', () => {
        const { game, run } = setup();
        placeAt(ACTOR, 1, 134);
        placeAt(TARGET, 0, 0, 250); // exactly 150 from the actor
        run({ actionName: 'castSoulDrain', actorId: ACTOR, targetEntityId: TARGET });
        expect(game.combatManager.castSoulDrain).toHaveBeenCalledTimes(1);
        game.gameTime += 12; // cooldown elapsed
        Transform.x[TARGET] = 251;
        run({ actionName: 'castSoulDrain', actorId: ACTOR, targetEntityId: TARGET });
        expect(game.combatManager.castSoulDrain).toHaveBeenCalledTimes(1);
    });

    it('cooldown is per actor and cleared when turn state resets', () => {
        const { game, controller, run } = setup();
        placeAt(ACTOR, 1, 134);
        placeAt(OTHER, 1, 134);
        placeAt(TARGET, 0, 0, 150);
        run({ actionName: 'castSoulDrain', actorId: ACTOR, targetEntityId: TARGET });
        run({ actionName: 'castSoulDrain', actorId: OTHER, targetEntityId: TARGET });
        expect(game.combatManager.castSoulDrain).toHaveBeenCalledTimes(2);
        run({ actionName: 'castSoulDrain', actorId: ACTOR, targetEntityId: TARGET });
        expect(game.combatManager.castSoulDrain).toHaveBeenCalledTimes(2);
        controller.resetTurnState();
        run({ actionName: 'castSoulDrain', actorId: ACTOR, targetEntityId: TARGET });
        expect(game.combatManager.castSoulDrain).toHaveBeenCalledTimes(3);
    });
});
