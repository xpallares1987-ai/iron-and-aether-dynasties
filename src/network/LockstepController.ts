import { spendFor } from '../economy/ResourcePools';
import type { Game } from '../Game';
import type { PeerConnection } from './PeerConnection';
import type { NetworkCommand, LockstepTurnPayload, DesyncReportPayload } from './NetworkTypes';
import type { ReplayManager } from '../replay/ReplayManager';
import { Transform, Combat, Faction, ComponentMask, Masks, MAX_ENTITIES, ConstructionProgress, UnitType } from '../ecs/Components';
import { isTrainableUnitName, PRODUCTION_BUILDING_TYPES } from '../config/TrainableUnits';
import { GameConfig } from '../config/GameConfig';
import {
    HERO_ABILITY_TYPES, UPGRADE_TECH_TYPES, TOWER_UPGRADE_TYPES, OFFICER_ABILITIES, isOneOfNames,
} from '../config/CommandAllowlists';
import { getSimulationRandomState, resetSimulationRandom, seedSimulationRandom } from '../core/DeterministicRandom';
import { getUiAction, isEntityIndex, type UiActionContext, type UiActionCost } from './UiActionRegistry';
import { isStructureBuildType } from '../managers/BuildingPlacementHandler';
import { TILE_SIZE } from '../core/Constants';

/**
 * Fixed simulation ticks per lockstep turn. The game runs logic at 60 Hz, so
 * three ticks make the 50 ms turn. Turns are counted in ticks rather than
 * frames: every peer runs exactly this many updateLogic() calls per turn,
 * whatever its frame rate, which is what keeps lockstep in sync.
 */
export const LOCKSTEP_TICKS_PER_TURN = 3;

/**
 * Turns between checksum samples. The state at the start of every turn that
 * is a multiple of this is hashed by both peers and compared.
 */
export const CHECKSUM_INTERVAL_TURNS = 50;

export interface LockstepCallbacks {
    onDesync?: (report: DesyncReportPayload) => void;
    onLagStateChanged?: (isLagging: boolean, waitingFor: string) => void;
    onGameOver?: (winnerIndex: number) => void;
}

export class LockstepController {
    public game: Game;
    public peerConn: PeerConnection | null = null;
    public replayManager: ReplayManager;
    public isMultiplayerActive: boolean = false;
    public localPlayerIndex: number = 0; // 0 for Host, 1 for Guest

    public currentTurn: number = 0;
    /** Seed shared by both peers for this match (0 when not in multiplayer). */
    public matchSeed: number = 0;
    public turnDurationMs: number = 50; // 20 ticks/second
    public turnDelay: number = 2; // Input buffer lead turns (100ms)

    private localCommandQueue: Map<number, NetworkCommand[]> = new Map();
    private remoteCommandQueue: Map<number, NetworkCommand[]> = new Map();
    /** Single-player orders waiting for the next turn boundary (runLocalTurn). */
    private pendingLocalCommands: NetworkCommand[] = [];
    /**
     * Last simulation time each cooldown-gated UI action ran, keyed by
     * player, actor and action. Game time advances by a fixed step on
     * every peer (and in replays), so the gate opens on the same turn
     * everywhere; a modified peer cannot forge it from the packet.
     */
    private uiActionCooldowns: Map<string, number> = new Map();
    /** Checksums of the state at the start of a turn, keyed by that turn. */
    private localChecksums: Map<number, number> = new Map();
    private remoteChecksums: Map<number, number> = new Map();
    /**
     * Sampled checksums still to be sent to the peer, keyed by sampled turn.
     * Kept apart from localChecksums: when the peer's checksum arrives first,
     * compareChecksums drops the local entry at sample time, and the peer
     * must still receive ours to run its own comparison.
     */
    private outgoingChecksums: Map<number, number> = new Map();
    /**
     * Highest turn whose local commands were already sent. Turns below
     * turnDelay are never sent: both peers know they carry no commands.
     */
    private lastSentTurn: number = -1;

    private isWaitingForRemote: boolean = false;
    private waitStartTime: number = 0;
    private maxWaitTimeoutMs: number = 25000; // 25s timeout for disconnect
    private callbacks: LockstepCallbacks;

    constructor(game: Game, replayManager: ReplayManager, callbacks: LockstepCallbacks = {}) {
        this.game = game;
        this.replayManager = replayManager;
        this.callbacks = callbacks;
    }

    public initMultiplayer(peerConn: PeerConnection, localIndex: number, randomSeed: number) {
        this.peerConn = peerConn;
        this.localPlayerIndex = localIndex;
        this.isMultiplayerActive = true;
        this.resetTurnState();
        this.matchSeed = randomSeed;

        // Seed the simulation PRNG for deterministic lockstep. Consumers
        // import simulationRandom(); the global Math.random is not touched.
        seedSimulationRandom(randomSeed);
    }

    public stopMultiplayer() {
        this.isMultiplayerActive = false;
        this.matchSeed = 0;
        resetSimulationRandom();
        this.peerConn = null;
        this.resetTurnState();
    }

    /**
     * Back to turn 0 with empty queues. Game.startGame calls this (through
     * initMultiplayer, or directly) so a match never inherits turns from the
     * previous one.
     */
    public resetTurnState() {
        this.currentTurn = 0;
        this.lastSentTurn = this.turnDelay - 1;
        this.localCommandQueue.clear();
        this.remoteCommandQueue.clear();
        this.pendingLocalCommands = [];
        this.localChecksums.clear();
        this.remoteChecksums.clear();
        this.outgoingChecksums.clear();
        this.uiActionCooldowns.clear();
        if (this.isWaitingForRemote) {
            this.isWaitingForRemote = false;
            this.callbacks.onLagStateChanged?.(false, '');
        }
    }

    /**
     * Restarts the disconnect timeout. Called on resume: a shared pause
     * stops both peers, and the time spent paused is not lag.
     */
    public restartWaitClock() {
        if (this.isWaitingForRemote) this.waitStartTime = Date.now();
    }

    /** The turn a command issued now would execute on (always one not sent yet). */
    public nextCommandTurn(): number {
        return Math.max(this.currentTurn + this.turnDelay, this.lastSentTurn + 1);
    }

    /**
     * Queue a local player command. It runs on both peers on the same turn,
     * turnDelay turns from now (or the first turn not sent yet), which hides
     * the network round trip behind the input delay.
     */
    public queueLocalCommand(cmd: Omit<NetworkCommand, 'playerIndex' | 'timestamp'>) {
        const fullCmd: NetworkCommand = {
            ...cmd,
            playerIndex: this.isMultiplayerActive ? this.localPlayerIndex : 0,
            timestamp: Date.now()
        };
        if (!this.isMultiplayerActive) {
            // No peer to wait for: run on the next turn boundary.
            this.pendingLocalCommands.push(fullCmd);
            return;
        }
        const targetTurn = this.nextCommandTurn();

        if (!this.localCommandQueue.has(targetTurn)) {
            this.localCommandQueue.set(targetTurn, []);
        }
        this.localCommandQueue.get(targetTurn)!.push(fullCmd);
    }

    /**
     * Called when a turn packet is received from the remote peer.
     */
    public handleRemoteTurnPacket(payload: LockstepTurnPayload) {
        const turn = payload.turn;
        if (turn < this.currentTurn) return; // Already executed; can never be applied.
        if (turn < this.turnDelay) return; // Never sent by an honest peer.
        // An honest peer is at most turnDelay turns ahead of us (it needs our
        // turn N to run turn N) and sends turnDelay turns ahead of itself.
        // Anything further is a modified peer trying to grow our queues.
        if (turn > this.currentTurn + 2 * this.turnDelay + 1) {
            console.warn('[LockstepController] Dropped remote turn too far ahead:', turn);
            return;
        }
        if (this.remoteCommandQueue.has(turn)) return; // Turns are immutable once received.
        // The remote peer is exactly one player. Derive its index from our
        // role instead of trusting the playerIndex claimed inside each
        // command, so a modified guest cannot issue orders as the host
        // (or vice versa).
        const expectedRemoteIndex = this.localPlayerIndex === 0 ? 1 : 0;
        const received = payload.commands || [];
        const commands = received.filter(cmd => cmd.playerIndex === expectedRemoteIndex);
        if (commands.length !== received.length) {
            console.warn('[LockstepController] Dropped remote commands with spoofed playerIndex.');
        }
        this.remoteCommandQueue.set(turn, commands);
        if (payload.stateChecksum !== undefined) {
            // The checksum in the packet for turn N describes the state at
            // the start of turn N - turnDelay (when the packet was sent).
            const sampledTurn = turn - this.turnDelay;
            if (sampledTurn % CHECKSUM_INTERVAL_TURNS === 0) {
                this.remoteChecksums.set(sampledTurn, payload.stateChecksum);
                this.compareChecksums(sampledTurn);
            }
        }
    }

    /**
     * Runs the lockstep side of one turn boundary.
     *
     * Every call first sends our commands for every turn up to
     * currentTurn + turnDelay that was not sent yet, whether or not the
     * peer's turn has arrived. Sending is never conditional on receiving, so
     * both peers always make progress (turns below turnDelay carry no
     * commands on either side and are not waited for).
     *
     * Then, if the peer's commands for the current turn are here, both
     * players' commands are executed in a fixed order (player 0 first) and
     * the turn advances. Returns false, without executing, while waiting.
     * Game calls this once every LOCKSTEP_TICKS_PER_TURN fixed ticks, before
     * the first tick of the turn (see Game.advanceSimulationTick).
     */
    public update(_dt: number): boolean {
        if (!this.isMultiplayerActive) {
            return true; // Singleplayer runs free
        }

        // 1. Sample the state at the start of this turn (once), then send.
        if (this.currentTurn % CHECKSUM_INTERVAL_TURNS === 0 && !this.localChecksums.has(this.currentTurn)) {
            const checksum = this.calculateStateChecksum();
            this.localChecksums.set(this.currentTurn, checksum);
            this.outgoingChecksums.set(this.currentTurn, checksum);
            this.compareChecksums(this.currentTurn);
        }
        this.sendPendingTurns();

        // 2. Wait for the peer's commands for this turn.
        const needsRemote = this.currentTurn >= this.turnDelay;
        if (needsRemote && !this.remoteCommandQueue.has(this.currentTurn)) {
            if (!this.isWaitingForRemote) {
                this.isWaitingForRemote = true;
                this.waitStartTime = Date.now();
                this.callbacks.onLagStateChanged?.(true, this.localPlayerIndex === 0 ? 'Guest' : 'Host');
            } else if (Date.now() - this.waitStartTime > this.maxWaitTimeoutMs) {
                console.error('[LockstepController] Remote peer timed out.');
                this.peerConn?.disconnect();
            }
            return false;
        }
        if (this.isWaitingForRemote) {
            this.isWaitingForRemote = false;
            this.callbacks.onLagStateChanged?.(false, '');
        }

        // 3. Execute both players' commands in player order, so each peer
        // applies them identically whichever is local.
        const localCommands = this.localCommandQueue.get(this.currentTurn) || [];
        const remoteCommands = this.remoteCommandQueue.get(this.currentTurn) || [];
        const allCommands = this.localPlayerIndex === 0
            ? [...localCommands, ...remoteCommands]
            : [...remoteCommands, ...localCommands];
        for (const cmd of allCommands) {
            this.executeCommand(cmd);
        }

        if (this.replayManager.isRecording && allCommands.length > 0) {
            this.replayManager.recordTurn(this.currentTurn, allCommands, this.game.gameTime * 1000);
        }

        this.localCommandQueue.delete(this.currentTurn);
        this.remoteCommandQueue.delete(this.currentTurn);
        this.currentTurn++;
        return true;
    }

    /**
     * Single-player turn boundary: runs the orders issued since the last
     * boundary and records them, so a replay re-applies them on the same
     * turn (ReplayViewer.applyTurn) and reproduces the match.
     */
    public runLocalTurn(turn: number) {
        if (this.pendingLocalCommands.length === 0) return;
        const commands = this.pendingLocalCommands;
        this.pendingLocalCommands = [];
        for (const cmd of commands) {
            this.executeCommand(cmd);
        }
        if (this.replayManager.isRecording) {
            this.replayManager.recordTurn(turn, commands, this.game.gameTime * 1000);
        }
    }

    /** Sends every not-yet-sent turn up to currentTurn + turnDelay. */
    private sendPendingTurns() {
        const lastTurnToSend = this.currentTurn + this.turnDelay;
        while (this.lastSentTurn < lastTurnToSend) {
            const turn = this.lastSentTurn + 1;
            const sampledTurn = turn - this.turnDelay;
            const stateChecksum = this.outgoingChecksums.get(sampledTurn);
            this.outgoingChecksums.delete(sampledTurn);
            this.peerConn?.sendPacket({
                type: 'LOCKSTEP_TURN',
                payload: {
                    turn,
                    commands: this.localCommandQueue.get(turn) || [],
                    ...(stateChecksum !== undefined ? { stateChecksum } : {})
                }
            });
            this.lastSentTurn = turn;
        }
    }

    /** Reports a desync once both checksums of a sampled turn are known. */
    private compareChecksums(turn: number) {
        const local = this.localChecksums.get(turn);
        const remote = this.remoteChecksums.get(turn);
        if (local === undefined || remote === undefined) return;
        this.localChecksums.delete(turn);
        this.remoteChecksums.delete(turn);
        if (local === remote) return;
        console.warn(`[Lockstep] Desync detected on turn ${turn}! Local: ${local}, Remote: ${remote}`);
        this.callbacks.onDesync?.({
            turn,
            localChecksum: local,
            remoteChecksum: remote,
            localEntitiesCount: this.countActiveEntities()
        });
    }

    /** True when the entity exists and belongs to the given player's faction. */
    private isOwnedBy(entityId: number, playerIndex: number): boolean {
        return entityId >= 0 && entityId < MAX_ENTITIES
            && (Masks[entityId] & ComponentMask.Faction) !== 0
            && Faction[entityId] === playerIndex;
    }

    /**
     * The ids of an order that exist and belong to the issuer, deduplicated
     * and in ascending order (the order the old selection loops used).
     */
    private ownedIds(entityIds: readonly number[] | undefined, playerIndex: number): number[] {
        if (!entityIds) return [];
        return [...new Set(entityIds)].filter(id => this.isOwnedBy(id, playerIndex)).sort((a, b) => a - b);
    }

    /**
     * Validates and deducts a command cost from the issuing player's resource
     * pool (faction 0: player pool, faction 1: AI/guest pool, mirroring
     * Game.queueUnit). Returns false without deducting when unaffordable.
     */
    private trySpend(playerIndex: number, cost: CommandCost): boolean {
        return spendFor(this.game, playerIndex, cost);
    }

    /**
     * Dispatch deterministic network command to the ECS RTS engine.
     *
     * The issuing player is never trusted beyond its role: entity orders only
     * affect entities of the issuer's faction, structure creation and
     * upgrades are allowlisted and paid from the issuer's pool, and every
     * name carried by a command is checked against an allowlist.
     */
    public executeCommand(cmd: NetworkCommand) {
        if (cmd.playerIndex !== 0 && cmd.playerIndex !== 1) return;
        switch (cmd.type) {
            case 'MOVE':
                // A real move order (formation, flow field, smart-click on
                // resources / gates / garrisons), not a teleport.
                if (cmd.targetX !== undefined && cmd.targetY !== undefined) {
                    const ids = this.ownedIds(cmd.entityIds, cmd.playerIndex);
                    this.game.inputManager.orderCommandHandler.executeMoveOrder(ids, cmd.targetX, cmd.targetY, cmd.playerIndex);
                }
                break;

            case 'SET_STANCE':
                if (cmd.stance !== undefined && cmd.stance >= 0 && cmd.stance <= 3) {
                    this.game.applyStance(this.ownedIds(cmd.entityIds, cmd.playerIndex), cmd.stance);
                }
                break;

            case 'TRAIN_UNIT': {
                const building = cmd.targetEntityId;
                if (building === undefined || !isTrainableUnitName(cmd.unitName)) break;
                if (!this.isOwnedBy(building, cmd.playerIndex) || Combat.hp[building] <= 0) break;
                if (!PRODUCTION_BUILDING_TYPES.includes(UnitType[building]) || ConstructionProgress[building] > 0) break;
                this.game.queueUnit(building, cmd.unitName, cmd.playerIndex);
                break;
            }

            case 'CANCEL_TRAIN': {
                const building = cmd.targetEntityId;
                if (building === undefined || cmd.slotIndex === undefined) break;
                if (!this.isOwnedBy(building, cmd.playerIndex)) break;
                this.game.cancelQueueItem(building, cmd.slotIndex);
                break;
            }

            case 'CAST_SPELL': {
                // The caster travels in the order; castHeroAbilityForEntity
                // uses the caster's own faction, never the local selection.
                const caster = cmd.entityIds?.[0];
                if (caster === undefined || !this.isOwnedBy(caster, cmd.playerIndex)) break;
                if (!isOneOfNames(cmd.spellName, HERO_ABILITY_TYPES)) break;
                this.game.combatManager.castHeroAbilityForEntity(caster, cmd.spellName);
                break;
            }

            case 'PATROL':
                if (cmd.targetX !== undefined && cmd.targetY !== undefined) {
                    this.game.inputManager.orderCommandHandler.executePatrolOrder(
                        this.ownedIds(cmd.entityIds, cmd.playerIndex), cmd.targetX, cmd.targetY);
                }
                break;

            case 'POSSESS':
                if (cmd.targetX !== undefined && cmd.targetY !== undefined) {
                    this.game.inputManager.orderCommandHandler.executePossessOrder(
                        this.ownedIds(cmd.entityIds, cmd.playerIndex), cmd.targetX, cmd.targetY);
                }
                break;

            case 'UNGARRISON': {
                const host = cmd.targetEntityId;
                if (host !== undefined && this.isOwnedBy(host, cmd.playerIndex)) {
                    this.game.combatManager.ungarrisonAll(host);
                }
                break;
            }

            case 'UPGRADE_BUILDING':
                this.executeTowerUpgrade(cmd);
                break;

            case 'RESEARCH': {
                // Research is per faction: the issuer pays and gets the effect.
                if (!isOneOfNames(cmd.techName, UPGRADE_TECH_TYPES)) break;
                const source = cmd.targetEntityId;
                if (source !== undefined && !this.isOwnedBy(source, cmd.playerIndex)) break;
                this.game.combatManager.researchUpgrade(cmd.techName, source, cmd.playerIndex);
                break;
            }

            case 'MORALE_ABILITY':
                this.executeMoraleAbility(cmd);
                break;

            case 'COMMANDER_ABILITY':
                this.executeCommanderAbility(cmd);
                break;

            case 'BUILD_STRUCTURE': {
                if (!cmd.buildingType || cmd.targetX === undefined || cmd.targetY === undefined) break;
                if (!isStructureBuildType(cmd.buildingType)) {
                    console.warn('[LockstepController] Rejected BUILD_STRUCTURE with non-catalogue type:', cmd.buildingType);
                    break;
                }
                // Placement, terrain, cost (issuer's pool) and worker
                // assignment run here, identically on both peers.
                this.game.inputManager.buildingPlacementHandler.executeBuildStructure(
                    cmd.targetX, cmd.targetY, cmd.buildingType, cmd.playerIndex,
                    this.ownedIds(cmd.entityIds, cmd.playerIndex),
                );
                break;
            }

            case 'USE_ITEM':
                if (cmd.slotIndex !== undefined && cmd.entityIds && cmd.entityIds[0] !== undefined
                    && this.isOwnedBy(cmd.entityIds[0], cmd.playerIndex)) {
                    this.game.heroManager.useItem(cmd.entityIds[0], cmd.slotIndex);
                }
                break;
            case 'UI_ACTION':
                this.executeUiAction(cmd);
                break;
        }
    }

    /**
     * Runs a registered command-card action for the issuer after checking its
     * actor, target and arguments against the registry entry. Anything that
     * does not match is dropped, on every peer alike.
     */
    private executeUiAction(cmd: NetworkCommand) {
        const spec = getUiAction(cmd.actionName);
        if (!spec) return;
        const player = cmd.playerIndex;

        let actor = -1;
        if (spec.actor !== 'none') {
            if (!isEntityIndex(cmd.actorId)) return;
            actor = cmd.actorId;
            if (spec.actor === 'owned' ? !this.isOwnedBy(actor, player) : !this.isUsableBy(actor, player)) return;
            if ((Masks[actor] & ComponentMask.Combat) !== 0 && Combat.hp[actor] <= 0) return;
            if (spec.actorTypes && !spec.actorTypes.includes(UnitType[actor])) return;
        }

        let target = -1;
        if (spec.target) {
            if (!isEntityIndex(cmd.targetEntityId) || Masks[cmd.targetEntityId] === 0) return;
            target = cmd.targetEntityId;
            if (spec.target !== 'exists' && !this.isAlive(target)) return;
            if (spec.target === 'enemy' && Faction[target] === player) return;
            if (spec.target === 'ally' && Faction[target] !== player) return;
            if (spec.targetTypes && !spec.targetTypes.includes(UnitType[target])) return;
        }

        if (spec.point) {
            // Finite and inside the map. The map size comes from the
            // scenario both peers loaded, never from the packet; with no
            // map loaded there is nowhere legitimate to aim, so fail closed.
            const mapW = this.game.cols * TILE_SIZE;
            const mapH = this.game.rows * TILE_SIZE;
            if (!(Number.isFinite(cmd.targetX) && Number.isFinite(cmd.targetY)
                && cmd.targetX! >= 0 && cmd.targetX! <= mapW
                && cmd.targetY! >= 0 && cmd.targetY! <= mapH)) return;
        }
        if (spec.range !== undefined && actor !== -1) {
            const tx = target !== -1 ? Transform.x[target] : cmd.targetX!;
            const ty = target !== -1 ? Transform.y[target] : cmd.targetY!;
            const dx = tx - Transform.x[actor];
            const dy = ty - Transform.y[actor];
            // NaN positions fail this comparison, as they should.
            if (!(dx * dx + dy * dy <= spec.range * spec.range)) return;
        }
        const value = cmd.value ?? 0;
        if (!Number.isFinite(value)) return;
        if (spec.values && !spec.values.includes(value)) return;
        const param = cmd.param ?? '';
        if (typeof param !== 'string') return;
        if (spec.params && !spec.params.includes(param)) return;

        const ctx: UiActionContext = {
            game: this.game, player, actor, target,
            x: cmd.targetX ?? 0, y: cmd.targetY ?? 0, value, param,
            canAfford: (cost: UiActionCost) => this.canAfford(player, normalizeCost(cost)),
            spend: (cost: UiActionCost) => this.trySpend(player, normalizeCost(cost)),
        };
        if (spec.check && !spec.check(ctx)) return;
        if (spec.cooldown !== undefined) {
            const now = Number.isFinite(this.game.gameTime) ? this.game.gameTime : 0;
            const key = `${player}:${actor}:${cmd.actionName}`;
            const last = this.uiActionCooldowns.get(key);
            if (last !== undefined && now >= last && now - last < spec.cooldown) return;
            this.uiActionCooldowns.set(key, now);
        }
        spec.run(ctx);
    }

    /** An existing entity that is the player's own or neutral (not the opponent's). */
    private isUsableBy(entityId: number, playerIndex: number): boolean {
        if (Masks[entityId] === 0) return false;
        if ((Masks[entityId] & ComponentMask.Faction) === 0) return true;
        const f = Faction[entityId];
        return f === playerIndex || (f !== 0 && f !== 1);
    }

    private isAlive(entityId: number): boolean {
        return (Masks[entityId] & ComponentMask.Combat) !== 0 && Combat.hp[entityId] > 0;
    }

    private canAfford(playerIndex: number, cost: CommandCost): boolean {
        const g = this.game;
        return playerIndex === 0
            ? g.resources >= cost.gold && g.wood >= cost.wood && g.stone >= cost.stone && g.food >= cost.food
            : g.aiResources >= cost.gold && g.aiWood >= cost.wood && g.aiStone >= cost.stone && g.aiFood >= cost.food;
    }

    /**
     * UPGRADE_BUILDING: a base tower (or a guard tower, for flak) of the
     * issuer becomes one of its upgrades, paid from the issuer's pool.
     */
    private executeTowerUpgrade(cmd: NetworkCommand) {
        const tower = cmd.targetEntityId;
        if (tower === undefined || !this.isOwnedBy(tower, cmd.playerIndex) || Combat.hp[tower] <= 0) return;
        if (!isOneOfNames(cmd.buildingType, TOWER_UPGRADE_TYPES)) return;
        if (ConstructionProgress[tower] > 0) return;
        const kind = cmd.buildingType;
        if (kind === 'Flak') {
            if (UnitType[tower] !== 4 && UnitType[tower] !== 45) return;
            if (!this.trySpend(cmd.playerIndex, FLAK_UPGRADE_COST)) return;
            this.game.combatManager.applyFlakUpgrade(tower);
            return;
        }
        if (UnitType[tower] !== 4) return;
        // Same prerequisites as the tower's command card.
        if (kind === 'CannonTower' && !this.game.hasBuilding(9, cmd.playerIndex)) return;
        if (kind === 'MagicTower' && this.game.getTownHallTier(cmd.playerIndex) < 3) return;
        if (!this.trySpend(cmd.playerIndex, TOWER_UPGRADE_COSTS[kind])) return;
        this.game.combatManager.applyTowerUpgrade(tower, kind);
    }

    /** MORALE_ABILITY: an officer shout of the issuer, or a squad formation. */
    private executeMoraleAbility(cmd: NetworkCommand) {
        const morale = this.game.moraleManager;
        if (cmd.abilityName === 'formation') {
            const formation = cmd.value;
            if (formation === undefined || formation < 0 || formation > 5) return;
            morale.setSquadFormation(this.ownedIds(cmd.entityIds, cmd.playerIndex), formation as 0 | 1 | 2 | 3 | 4 | 5);
            return;
        }
        if (!isOneOfNames(cmd.abilityName, OFFICER_ABILITIES)) return;
        if (cmd.abilityName === 'rallyHorn') morale.triggerRallyHorn(cmd.playerIndex);
        else if (cmd.abilityName === 'fearRoar') morale.triggerFearRoar(cmd.playerIndex);
        else morale.triggerHoldLine(cmd.playerIndex);
    }

    /**
     * COMMANDER_ABILITY: a commander power of the issuer (energy and
     * cooldown are checked by executePower), or its archetype / masteries.
     */
    private executeCommanderAbility(cmd: NetworkCommand) {
        const commander = this.game.commanderManager;
        const faction = cmd.playerIndex;
        switch (cmd.abilityName) {
            case 'power': {
                const slot = cmd.slotIndex;
                if (slot !== 1 && slot !== 2 && slot !== 3 && slot !== 4) return;
                if (cmd.targetX === undefined || cmd.targetY === undefined) return;
                commander.executePower(faction, slot, cmd.targetX, cmd.targetY);
                return;
            }
            case 'archetype':
                if (cmd.value !== undefined && cmd.value >= 0 && cmd.value <= 3) commander.setArchetype(faction, cmd.value);
                return;
            case 'mastery1':
            case 'mastery2':
            case 'mastery3':
                if (cmd.value !== undefined) commander.setMastery(faction, Number(cmd.abilityName.slice(-1)) as 1 | 2 | 3, cmd.value);
                return;
        }
    }

    /**
     * Deterministic checksum of the simulation state both peers must share:
     * both resource pools, researched tech, the simulation PRNG state, and
     * per rendered entity its id, type, component mask, faction, rounded
     * position/HP and rounded construction progress. Integer or
     * integer-rounded inputs only, so float noise below one unit cannot
     * report a false desync; a diverged PRNG stream (e.g. a local-only
     * consumer) is caught at the next sample instead of whenever it happens
     * to change a unit.
     */
    public calculateStateChecksum(): number {
        // FNV-1a in 32-bit integer arithmetic (Math.imul), so the hash never
        // leaves the int range and does not depend on float rounding.
        let hash = 0x811c9dc5 | 0;
        const prime = 0x01000193;
        const mix = (v: number) => { hash = Math.imul(hash ^ (v | 0), prime); };

        // Hash both resource pools.
        const g = this.game;
        mix(Math.floor(g.resources)); mix(Math.floor(g.wood)); mix(Math.floor(g.stone)); mix(Math.floor(g.food));
        mix(Math.floor(g.aiResources)); mix(Math.floor(g.aiWood)); mix(Math.floor(g.aiStone)); mix(Math.floor(g.aiFood));

        // Hash each faction's researched tech (levels and one-off flags).
        if (g.tech) {
            for (const state of g.tech) {
                for (const key of UPGRADE_TECH_TYPES) mix(Number(state[key]));
            }
        }

        // Hash the simulation PRNG state: identical streams are a lockstep
        // invariant, and this detects a divergence before it moves a unit.
        mix(getSimulationRandomState());

        // Hash entities
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if ((Masks[i] & ComponentMask.Render) && (Masks[i] & ComponentMask.Transform)) {
                mix(i);
                mix(UnitType[i]);
                mix(Masks[i]);
                mix(Math.round(Transform.x[i]) & 0xffff);
                mix(Math.round(Transform.y[i]) & 0xffff);
                mix(Math.round(Combat.hp[i]) & 0xffff);
                mix(Math.round(ConstructionProgress[i]) & 0xffff);
                mix(Faction[i] & 0xf);
            }
        }
        return hash >>> 0;
    }

    private countActiveEntities(): number {
        let count = 0;
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if (Masks[i] & ComponentMask.Render) count++;
        }
        return count;
    }

}

interface CommandCost {
    gold: number;
    wood: number;
    stone: number;
    food: number;
}

type PartialCost = { gold?: number; wood?: number; stone?: number; food?: number };

function normalizeCost(cost: PartialCost): CommandCost {
    return {
        gold: cost.gold ?? 0,
        wood: cost.wood ?? 0,
        stone: cost.stone ?? 0,
        food: cost.food ?? 0,
    };
}

/** Tower branch prices (TechManager.upgradeTower uses the same entries). */
const TOWER_UPGRADE_COSTS: Record<'CannonTower' | 'MagicTower' | 'GuardTower', CommandCost> = {
    CannonTower: normalizeCost(GameConfig.costs.upgrades.cannonTower),
    MagicTower: normalizeCost(GameConfig.costs.upgrades.magicTower),
    GuardTower: normalizeCost(GameConfig.costs.upgrades.guardTower),
};

/** Flak cannon price (AerialFleetManager.upgradeTowerToFlak). */
const FLAK_UPGRADE_COST: CommandCost = { gold: 120, wood: 80, stone: 40, food: 0 };
