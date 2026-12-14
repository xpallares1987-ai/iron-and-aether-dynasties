import { afterEach, describe, expect, it, vi } from 'vitest';
import { LockstepController } from '../LockstepController';
import { Combat, ComponentMask, Faction, Masks, Transform, UnitType } from '../../ecs/Components';
import type { Game } from '../../Game';
import type { ReplayManager } from '../../replay/ReplayManager';
import type { NetworkCommand } from '../NetworkTypes';
import { UI_ACTIONS } from '../UiActionRegistry';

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
