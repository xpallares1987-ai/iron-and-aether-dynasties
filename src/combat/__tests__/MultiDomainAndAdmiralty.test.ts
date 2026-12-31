import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ECS } from '../../ecs/ECS';
import {
    ActiveSatchelCharges,
    AerialState,
    Combat,
    ComponentMask,
    EarthShakerState,
    EspionageState,
    Faction,
    Garrison,
    GarrisonedIn,
    GlobalEspionageTech,
    NavalCombatState,
    PoisonedBuildings,
    Render,
    Transform,
    TransitTubeGarrison,
    TunnelBorerState,
    UnitType,
    Velocity,
} from '../../ecs/Components';
import { NavalManager } from '../NavalManager';
import { AerialFleetManager } from '../AerialFleetManager';
import { SubterraneanManager } from '../SubterraneanManager';
import { EspionageManager, ESPIONAGE_TECH_META } from '../EspionageManager';
import {
    AdmiraltyCovertHUD,
    collectAdmiraltyCovertSnapshot,
    formatTechCost,
} from '../../ui/hud/AdmiraltyCovertHUD';
import { UI_ACTIONS } from '../../network/UiActionRegistry';
import { GameConfig } from '../../config/GameConfig';

class FakeClassList {
    private classes = new Set<string>();
    add(...names: string[]) { names.forEach((n) => this.classes.add(n)); }
    remove(...names: string[]) { names.forEach((n) => this.classes.delete(n)); }
    contains(name: string) { return this.classes.has(name); }
    toggle(name: string, force?: boolean) {
        if (force === undefined) {
            if (this.classes.has(name)) { this.classes.delete(name); return false; }
            this.classes.add(name); return true;
        }
        if (force) this.classes.add(name); else this.classes.delete(name);
        return force;
    }
    setFromString(val: string) {
        this.classes.clear();
        val.split(/\s+/).filter(Boolean).forEach((c) => this.classes.add(c));
    }
    toString() { return Array.from(this.classes).join(' '); }
}

class FakeElement {
    tagName: string;
    id = '';
    title = '';
    type = '';
    role = '';
    disabled = false;
    style: Record<string, string> = {};
    children: FakeElement[] = [];
    parentNode: FakeElement | null = null;
    classList = new FakeClassList();
    attrs: Record<string, string> = {};
    listeners: Record<string, Array<(e: any) => void>> = {};
    private _text = '';

    constructor(tag: string) {
        this.tagName = tag.toUpperCase();
    }

    get className() { return this.classList.toString(); }
    set className(val: string) { this.classList.setFromString(val); }

    get textContent(): string {
        if (this.children.length === 0) return this._text;
        return this._text + this.children.map((c) => c.textContent).join('');
    }
    set textContent(v: string) {
        this._text = v;
        this.children = [];
    }

    setAttribute(k: string, v: string) {
        this.attrs[k] = v;
        if (k === 'id') this.id = v;
        if (k === 'class') this.className = v;
    }
    getAttribute(k: string) { return this.attrs[k] ?? null; }

    appendChild(child: any) {
        if (child && typeof child === 'object') {
            child.parentNode = this;
            this.children.push(child);
        }
        return child;
    }
    removeChild(child: FakeElement) {
        const idx = this.children.indexOf(child);
        if (idx >= 0) {
            this.children.splice(idx, 1);
            child.parentNode = null;
        }
        return child;
    }
    remove() {
        if (this.parentNode) this.parentNode.removeChild(this);
    }
    replaceChildren(...nodes: any[]) {
        this.children.forEach((c) => { c.parentNode = null; });
        this.children = [];
        this._text = '';
        for (const n of nodes) {
            if (typeof n === 'string') {
                const t = new FakeElement('#text');
                t.textContent = n;
                this.appendChild(t);
            } else if (n) {
                this.appendChild(n);
            }
        }
    }
    addEventListener(type: string, fn: (e: any) => void) {
        if (!this.listeners[type]) this.listeners[type] = [];
        this.listeners[type].push(fn);
    }
    click() {
        if (this.disabled) return;
        for (const fn of this.listeners.click ?? []) fn({ target: this, preventDefault: () => {} });
    }
    querySelectorAll(_s: string) { return []; }

    findByAttr(key: string, value: string): FakeElement | null {
        if (this.attrs[key] === value) return this;
        for (const c of this.children) {
            const hit = c.findByAttr(key, value);
            if (hit) return hit;
        }
        return null;
    }
}

function makeFakeDocument() {
    const body = new FakeElement('body');
    return {
        body,
        doc: {
            body,
            createElement: (tag: string) => new FakeElement(tag),
            createTextNode: (text: string) => {
                const el = new FakeElement('#text');
                el.textContent = text;
                return el;
            },
        },
    };
}

function makeMockGame(ecs: ECS) {
    return {
        ecs,
        localPlayerIndex: 0,
        resources: 500,
        wood: 400,
        stone: 300,
        aiResources: 500,
        aiWood: 400,
        aiStone: 300,
        worldWidth: 2400,
        worldHeight: 1600,
        camera: { x: 0, y: 0, scale: 1 },
        cameraShake: 0,
        playerFaction: 'Humans',
        enemyFaction: 'Undead',
        isMultiplayer: false,
        map: {
            isWater: () => false,
            isWalkable: () => true,
            getTileType: () => 0,
            tileSize: 32,
        },
        audio: {
            playSpatial: vi.fn(),
            playUIClick: vi.fn(),
        },
        renderManager: {
            spawnDamageText: vi.fn(),
            addMinimapPing: vi.fn(),
            addCameraShake: vi.fn(),
            addRipple: vi.fn(),
        },
        effectManager: {
            spawnParticle: vi.fn(),
            addShockwave: vi.fn(),
            addExplosion: vi.fn(),
            addFloatingText: vi.fn(),
        },
        grid: {
            query: () => [],
            queryRadius: () => [],
        },
        spatialGrid: {
            query: () => [],
            queryRadius: () => [],
        },
        aiManager: {
            notifyUnderAttack: vi.fn(),
        },
        heroManager: {
            grantXpInRadius: vi.fn(),
        },
        bountyManager: {
            awardKillBounty: vi.fn(),
        },
        triggerScreenShake: vi.fn(),
        nextSimId: (() => {
            let seq = 1;
            return () => seq++;
        })(),
    } as any;
}

function makeMockCombatManager(ecs: ECS) {
    return {
        ecs,
        initCombatTypes: vi.fn(),
        spawnParticle: vi.fn(),
        spawnExplosion: vi.fn(),
        spawnProjectile: vi.fn(),
        applyDamage: vi.fn(),
        dealDamage: vi.fn(),
        handleUnitDeath: vi.fn(),
        spawnTower: vi.fn((faction: number, x: number, y: number) =>
            spawnSimpleUnit(ecs, faction, 4, x, y, 800),
        ),
        spawnUnit: vi.fn((faction: number, unitType: number, x: number, y: number) =>
            spawnSimpleUnit(ecs, faction, unitType, x, y, 100),
        ),
    } as any;
}

function spawnSimpleUnit(
    ecs: ECS,
    faction: number,
    unitType: number,
    x: number,
    y: number,
    hp = 300,
): number {
    const id = ecs.createEntity(
        ComponentMask.Transform |
            ComponentMask.Velocity |
            ComponentMask.Render |
            ComponentMask.Combat |
            ComponentMask.Faction |
            ComponentMask.UnitType,
    );
    Transform.x[id] = x;
    Transform.y[id] = y;
    Velocity.x[id] = 0;
    Velocity.y[id] = 0;
    Render.radius[id] = 18;
    Faction[id] = faction;
    UnitType[id] = unitType;
    Combat.hp[id] = hp;
    Combat.maxHp[id] = hp;
    Combat.damage[id] = 30;
    Combat.attackRange[id] = 200;
    return id;
}

describe('Multi-Domain Warfare Managers & AdmiraltyCovertHUD', () => {
    let ecs: ECS;
    let game: any;
    let cm: any;
    const origDocument = globalThis.document;

    beforeEach(() => {
        ecs = new ECS();
        ecs.reset();
        Garrison.clear();
        GarrisonedIn.fill(-1);
        ActiveSatchelCharges.length = 0;
        PoisonedBuildings.length = 0;
        GlobalEspionageTech.player = {
            deepCover: false,
            shrapnelSatchels: false,
            nightshadeToxins: false,
            spyNetwork: false,
        };
        GlobalEspionageTech.ai = {
            deepCover: false,
            shrapnelSatchels: false,
            nightshadeToxins: false,
            spyNetwork: false,
        };
        game = makeMockGame(ecs);
        cm = makeMockCombatManager(ecs);
    });

    afterEach(() => {
        (globalThis as any).document = origDocument;
    });

    it('NavalManager summarizes fleet telemetry and executes coordinated broadsides & sonar sweeps', () => {
        const naval = new NavalManager(game, cm);
        const galleon = naval.spawnWarGalleon(0, 400, 400);
        const flagship = naval.spawnFactionFlagship(0, 440, 420, 'Humans');
        const transport = naval.spawnLandingGalleon(0, 480, 400);
        const passenger = spawnSimpleUnit(ecs, 0, 0, 480, 400);
        Garrison.set(transport, [passenger]);
        GarrisonedIn[passenger] = transport;

        // Add an enemy ship within broadside range, a dock (46), and a salvage wreck (169)
        naval.spawnWarGalleon(1, 520, 440);
        spawnSimpleUnit(ecs, 0, 46, 300, 380, 1200);
        spawnSimpleUnit(ecs, 2, 169, 600, 420, 100);

        const summary = naval.getNavalSummary(0);
        expect(summary.totalShips).toBe(3);
        expect(summary.flagshipCount).toBe(1);
        expect(summary.flagshipReadyCount).toBe(1);
        expect(summary.primaryFlagshipId).toBe(flagship);
        expect(summary.warGalleonCount).toBe(1);
        expect(summary.transportCount).toBe(1);
        expect(summary.embarkedTroopsCount).toBe(1);
        expect(summary.dockCount).toBe(1);
        expect(summary.salvageableWreckCount).toBe(1);
        expect(summary.readyBroadsideCount).toBe(2);
        expect(summary.readySonarCount).toBe(3);

        const fired = naval.executeFleetBroadside(0);
        expect(fired).toBe(2);
        expect(
            NavalCombatState.broadsidePortCd[galleon] > 0 ||
                NavalCombatState.broadsideStarboardCd[galleon] > 0,
        ).toBe(true);

        const swept = naval.executeFleetSonarSweep(0);
        expect(swept).toBe(3);
        expect(NavalCombatState.sonarActive[galleon]).toBe(1);
        expect(NavalCombatState.sonarTimer[galleon]).toBeGreaterThan(0);

        const afterSummary = naval.getNavalSummary(0);
        expect(afterSummary.activeSonarCount).toBe(3);
        expect(afterSummary.readySonarCount).toBe(0);
    });

    it('AerialFleetManager summarizes Sky Citadels/Bombers/Flak and fires broadsides & paratrooper drops', () => {
        const aerial = new AerialFleetManager(game, cm);
        const citadel = aerial.spawnSkyCitadel(0, 600, 500);
        const bomber = aerial.spawnCarpetBomber(0, 640, 520);
        aerial.spawnFlakCannon(0, 500, 500);

        const summary = aerial.getAerialSummary(0);
        expect(summary.skyCitadelCount).toBe(1);
        expect(summary.readyBroadsideCitadels).toBe(1);
        expect(summary.readyParatrooperCitadels).toBe(1);
        expect(summary.primaryCitadelId).toBe(citadel);
        expect(summary.carpetBomberCount).toBe(1);
        expect(summary.primaryBomberId).toBe(bomber);
        expect(summary.flakCannonCount).toBe(1);

        const broadsidesFired = aerial.fireAllReadyBroadsides(0);
        expect(broadsidesFired).toBe(1);
        expect(AerialState.broadsideCooldown[citadel]).toBeGreaterThan(0);

        const dropsLaunched = aerial.launchReadyParatrooperDrops(0);
        expect(dropsLaunched).toBe(1);
        expect(AerialState.paratrooperCooldown[citadel]).toBeGreaterThan(0);
        expect(game.effectManager.addShockwave).toHaveBeenCalled();
    });

    it('SubterraneanManager summarizes Borers/Shakers/Tubes and toggles burrow, triggers fissures, and emerges squads', () => {
        const sub = new SubterraneanManager(game, cm);
        const borer = sub.spawnTunnelBorer(0, 700, 600);
        const shaker = sub.spawnEarthShaker(0, 750, 600);
        const tube = sub.spawnTransitTube(0, 800, 600);
        const squadMember = spawnSimpleUnit(ecs, 0, 0, 800, 600);
        TransitTubeGarrison[tube] = [squadMember];

        const summary = sub.getSubterraneanSummary(0);
        expect(summary.borerCount).toBe(1);
        expect(summary.burrowedBorerCount).toBe(0);
        expect(summary.earthShakerCount).toBe(1);
        expect(summary.readyFissureCount).toBe(1);
        expect(summary.transitTubeCount).toBe(1);
        expect(summary.garrisonedTroopsCount).toBe(1);
        expect(summary.loadedTubeId).toBe(tube);

        expect(sub.setAllBorersBurrowed(0, true)).toBe(1);
        expect(TunnelBorerState.isBurrowed[borer]).toBe(1);

        expect(sub.setAllBorersBurrowed(0, false)).toBe(1);
        expect(TunnelBorerState.isBurrowed[borer]).toBe(0);

        expect(sub.triggerReadyFissures(0)).toBe(1);
        expect(EarthShakerState.fissureCooldown[shaker]).toBeGreaterThan(0);

        expect(sub.emergeAllTubes(0)).toBe(1);
        expect(TransitTubeGarrison[tube].length).toBe(0);
    });

    it('EspionageManager tracks counter-intel threats, masks spies, executes opportunistic ops, and researches tech', () => {
        const esp = new EspionageManager(game, cm);
        spawnSimpleUnit(ecs, 0, 148, 220, 220, 1400); // Shadow Guild

        const infiltrator = esp.spawnShadowInfiltrator(0, 900, 500);
        const saboteur = esp.spawnMasterSaboteur(0, 920, 500);

        // Enemy economy building within range for opportunistic Siphon & Satchel
        const enemyFarm = spawnSimpleUnit(ecs, 1, 5, 950, 500, 800);
        // Friendly building with an incoming enemy satchel charge to trigger counter-intel alert
        const friendlyKeep = spawnSimpleUnit(ecs, 0, 1, 300, 300, 1500);
        ActiveSatchelCharges.push({
            id: 9001,
            targetEntity: friendlyKeep,
            x: 300,
            y: 300,
            timer: 4.5,
            maxTimer: 10,
            damage: 500,
            radius: 100,
            faction: 1,
            isBeingDefused: false,
            defuseProgress: 0,
        });

        // Initially infiltrator is undisguised; mask then drop cover
        expect(EspionageState.isDisguised[infiltrator]).toBe(0);
        expect(esp.setAllDisguised(0, true)).toBe(1);
        expect(EspionageState.isDisguised[infiltrator]).toBe(1);
        expect(esp.setAllDisguised(0, false)).toBe(1);
        expect(EspionageState.isDisguised[infiltrator]).toBe(0);

        const beforeSummary = esp.getCovertOpsSummary(0);
        expect(beforeSummary.shadowGuildCount).toBe(1);
        expect(beforeSummary.infiltratorCount).toBe(1);
        expect(beforeSummary.disguisedCount).toBe(0);
        expect(beforeSummary.saboteurCount).toBe(1);
        expect(beforeSummary.incomingEnemySatchels).toBe(1);
        expect(beforeSummary.nearestEnemySatchelTimer).toBeCloseTo(4.5, 1);

        // Opportunistic ops should fire Siphon (infiltrator) and Satchel (saboteur) on enemyFarm
        expect(enemyFarm).toBeGreaterThanOrEqual(0);
        expect(saboteur).toBeGreaterThanOrEqual(0);
        const opsExecuted = esp.executeOpportunisticOps(0);
        expect(opsExecuted).toBe(2);
        expect(ActiveSatchelCharges.some((s) => s.targetEntity === enemyFarm && s.faction === 0)).toBe(true);

        // Research Espionage Doctrine tech
        const costBefore = game.resources;
        const deepCoverCost = (GameConfig.costs.upgrades.deepCover as { gold?: number }).gold || 0;
        expect(esp.researchEspionageTech('deepCover', 0)).toBe(true);
        expect(GlobalEspionageTech.player.deepCover).toBe(true);
        expect(game.resources).toBe(costBefore - deepCoverCost);
        expect(esp.researchEspionageTech('deepCover', 0)).toBe(false); // already researched
        expect(ESPIONAGE_TECH_META).toHaveLength(4);
    });

    it('AdmiraltyCovertHUD switches tabs, renders urgent alerts, invokes callbacks, and enforces tech availability', () => {
        const { doc, body } = makeFakeDocument();
        (globalThis as any).document = doc;

        const naval = new NavalManager(game, cm);
        const aerial = new AerialFleetManager(game, cm);
        const sub = new SubterraneanManager(game, cm);
        const esp = new EspionageManager(game, cm);

        const flagship = naval.spawnFactionFlagship(0, 420, 420, 'Humans');
        aerial.spawnSkyCitadel(0, 620, 520);
        sub.spawnTunnelBorer(0, 720, 620);
        sub.spawnEarthShaker(0, 760, 620);
        spawnSimpleUnit(ecs, 0, 148, 250, 250, 1400); // Shadow Guild
        const spy = esp.spawnShadowInfiltrator(0, 880, 500);
        const friendlyKeep = spawnSimpleUnit(ecs, 0, 1, 310, 310, 1500);
        ActiveSatchelCharges.push({
            id: 9002,
            targetEntity: friendlyKeep,
            x: 310,
            y: 310,
            timer: 3.2,
            maxTimer: 10,
            damage: 500,
            radius: 100,
            faction: 1,
            isBeingDefused: false,
            defuseProgress: 0,
        });

        const adapter = {
            localPlayerIndex: 0,
            resources: 500,
            wood: 400,
            stone: 300,
            navalManager: naval,
            combatManager: {
                getAerialSummary: (f: number) => aerial.getAerialSummary(f),
                getSubterraneanSummary: (f: number) => sub.getSubterraneanSummary(f),
                getCovertOpsSummary: (f: number) => esp.getCovertOpsSummary(f),
            },
        };

        const callbacks = {
            onFleetBroadside: vi.fn(),
            onFleetSonarSweep: vi.fn(),
            onCastFlagshipAbility: vi.fn(),
            onAerialBroadside: vi.fn(),
            onAerialParatroopDrop: vi.fn(),
            onSetBorersBurrowed: vi.fn(),
            onTriggerSeismicFissures: vi.fn(),
            onEmergeAllTubes: vi.fn(),
            onSetInfiltratorsDisguised: vi.fn(),
            onExecuteOpportunisticSpyOps: vi.fn(),
            onResearchEspionageTech: vi.fn(),
            onFocusEntity: vi.fn(),
            onFocusPosition: vi.fn(),
        };

        const snap = collectAdmiraltyCovertSnapshot(adapter);
        expect(snap.hasUrgentAlert).toBe(true);
        expect(snap.urgentAlertLabel).toContain('Enemy Satchel');
        expect(snap.techs.every((t) => t.canResearch)).toBe(true);
        expect(formatTechCost(150, 50, 25)).toBe('150g 50w 25s');

        const hud = new AdmiraltyCovertHUD(callbacks, { mountTo: body as unknown as HTMLElement });
        hud.setVisible(true);
        hud.update(adapter);
        expect(hud.isVisible()).toBe(true);

        const root = hud.root as unknown as FakeElement;

        // Urgent counter-intel locate button
        root.findByAttr('data-ach-action', 'focus-alert')?.click();
        expect(callbacks.onFocusPosition).toHaveBeenCalledWith(310, 310, 0xef4444);

        // Fleet tab actions
        root.findByAttr('data-ach-action', 'fleet-broadside')?.click();
        root.findByAttr('data-ach-action', 'fleet-sonar')?.click();
        root.findByAttr('data-ach-action', 'flagship-ability')?.click();
        expect(callbacks.onFleetBroadside).toHaveBeenCalledTimes(1);
        expect(callbacks.onFleetSonarSweep).toHaveBeenCalledTimes(1);
        expect(callbacks.onCastFlagshipAbility).toHaveBeenCalledWith(flagship);

        // Switch to Air & Deep tab
        root.findByAttr('data-ach-tab', 'airdeep')?.click();
        expect(hud.getActiveTab()).toBe('airdeep');
        root.findByAttr('data-ach-action', 'aerial-broadside')?.click();
        root.findByAttr('data-ach-action', 'aerial-paratroop')?.click();
        root.findByAttr('data-ach-action', 'toggle-borers')?.click();
        root.findByAttr('data-ach-action', 'seismic-fissure')?.click();
        expect(callbacks.onAerialBroadside).toHaveBeenCalledTimes(1);
        expect(callbacks.onAerialParatroopDrop).toHaveBeenCalledTimes(1);
        expect(callbacks.onSetBorersBurrowed).toHaveBeenCalledWith(true);
        expect(callbacks.onTriggerSeismicFissures).toHaveBeenCalledTimes(1);

        // Switch to Covert tab
        root.findByAttr('data-ach-tab', 'covert')?.click();
        expect(hud.getActiveTab()).toBe('covert');
        root.findByAttr('data-ach-action', 'focus-infiltrator')?.click();
        expect(callbacks.onFocusEntity).toHaveBeenCalledWith(spy, 880, 500);
        root.findByAttr('data-ach-action', 'toggle-disguise')?.click();
        expect(callbacks.onSetInfiltratorsDisguised).toHaveBeenCalledWith(true);
        root.findByAttr('data-ach-action', 'opportunistic-ops')?.click();
        expect(callbacks.onExecuteOpportunisticSpyOps).toHaveBeenCalledTimes(1);
        root.findByAttr('data-ach-tech', 'deepCover')?.click();
        expect(callbacks.onResearchEspionageTech).toHaveBeenCalledWith('deepCover');

        // Collapse / expand toggle
        root.findByAttr('data-ach-action', 'toggle-collapse')?.click();
        expect(root.classList.contains('is-compact')).toBe(true);
        root.findByAttr('data-ach-action', 'toggle-collapse')?.click();
        expect(root.classList.contains('is-compact')).toBe(false);

        hud.destroy();
    });

    it('UI_ACTIONS registers all 9 deterministic multi-domain lockstep actions', () => {
        const expectedActions = [
            'fleetBroadsideSalvo',
            'fleetSonarSweep',
            'aerialBroadsideBarrage',
            'aerialParatrooperDrop',
            'setAllBorersBurrowed',
            'triggerAllSeismicFissures',
            'emergeAllTransitTubes',
            'setAllInfiltratorsDisguise',
            'executeOpportunisticSpyOps',
        ] as const;

        for (const name of expectedActions) {
            expect(typeof UI_ACTIONS[name]?.run).toBe('function');
        }
    });
});
