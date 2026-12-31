import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
    StrongholdCommandHUD,
    collectStrongholdCommandSnapshot,
    formatTaxLabel,
    nextTaxStep,
    type StrongholdCommandGameAdapter,
} from '../hud/StrongholdCommandHUD';
import type { StrongholdSummary } from '../../castle/CastleManager';

import { FakeElement } from '../../test-utils/fakeDom';

function makeSummary(overrides: Partial<StrongholdSummary> = {}): StrongholdSummary {
    return {
        popularity: 76,
        tier: 'Stable',
        economySpeedMultiplier: 1.0,
        moraleBonusPct: 0,
        breakdown: { base: 50, rations: 0, diversity: 14, ale: 8, taxes: 0, feast: 0, total: 76 },
        rationLevel: 2,
        taxRate: 0,
        aleConsumption: 2,
        stock: { bread: 24, apples: 12, meat: 14, ale: 10, pitch: 20, totalFood: 50, foodVarietyCount: 4 },
        feastRemaining: 0,
        feastCooldown: 0,
        wallCount: 6,
        damagedWalls: 0,
        gateCount: 2,
        barredGates: 0,
        drawbridgeCount: 1,
        raisedDrawbridges: 0,
        mountedArchers: 4,
        oilPotCount: 2,
        readyOilPots: 2,
        pitchTrapCount: 3,
        activeInfernos: 0,
        isLockdownActive: false,
        siegeAlertActive: false,
        firstDamagedFortPos: null,
        ...overrides,
    };
}

describe('StrongholdCommandHUD', () => {
    const origDocument = globalThis.document;
    let fakeBody: FakeElement;

    beforeEach(() => {
        fakeBody = new FakeElement('body');
        (globalThis as any).document = {
            body: fakeBody,
            createElement: (tag: string) => new FakeElement(tag),
            createTextNode: (text: string) => {
                const el = new FakeElement('#text');
                el.textContent = text;
                return el;
            },
        };
    });

    afterEach(() => {
        (globalThis as any).document = origDocument;
    });

    it('formats tax labels and steps cleanly across the legal tax ladder', () => {
        expect(formatTaxLabel(-4)).toBe('Bribe++');
        expect(formatTaxLabel(-2)).toBe('Bribe');
        expect(formatTaxLabel(0)).toBe('0% Tax');
        expect(formatTaxLabel(2)).toBe('Low');
        expect(formatTaxLabel(4)).toBe('High');
        expect(formatTaxLabel(6)).toBe('Cruel');
        expect(formatTaxLabel(8)).toBe('Extort');

        expect(nextTaxStep(0, 1)).toBe(2);
        expect(nextTaxStep(0, -1)).toBe(-2);
        expect(nextTaxStep(-4, -1)).toBe(-4);
        expect(nextTaxStep(8, 1)).toBe(8);
    });

    it('collects accurate StrongholdCommandSnapshot availability flags', () => {
        const adapter: StrongholdCommandGameAdapter = {
            localPlayerIndex: 0,
            resources: 80,
            castleManager: {
                FEAST_COST_GOLD: 60,
                getStrongholdSummary: () => makeSummary(),
            },
        };
        const snap = collectStrongholdCommandSnapshot(adapter);
        expect(snap.canHostFeast).toBe(true);
        expect(snap.canStepRationsDown).toBe(true);
        expect(snap.canStepRationsUp).toBe(true);
        expect(snap.canStepTaxesDown).toBe(true);
        expect(snap.canStepTaxesUp).toBe(true);
        expect(snap.canToggleLockdown).toBe(true);
        expect(snap.canIgnitePitch).toBe(true);

        const brokeAdapter: StrongholdCommandGameAdapter = {
            localPlayerIndex: 0,
            resources: 20,
            castleManager: {
                FEAST_COST_GOLD: 60,
                getStrongholdSummary: () => makeSummary({ gateCount: 0, drawbridgeCount: 0, pitchTrapCount: 0 }),
            },
        };
        const brokeSnap = collectStrongholdCommandSnapshot(brokeAdapter);
        expect(brokeSnap.canHostFeast).toBe(false);
        expect(brokeSnap.canToggleLockdown).toBe(false);
        expect(brokeSnap.canIgnitePitch).toBe(false);
    });

    it('wires ration/tax steppers, Royal Feast, Ledger modal, Breach focus, Lockdown toggle, Pitch ignition, and collapse', () => {
        const onOpenCastleModal = vi.fn();
        const onSetRationLevel = vi.fn();
        const onSetTaxRate = vi.fn();
        const onHostRoyalFeast = vi.fn();
        const onToggleLockdown = vi.fn();
        const onIgnitePitch = vi.fn();
        const onFocusPosition = vi.fn();

        const hud = new StrongholdCommandHUD(
            {
                onOpenCastleModal,
                onSetRationLevel,
                onSetTaxRate,
                onHostRoyalFeast,
                onToggleLockdown,
                onIgnitePitch,
                onFocusPosition,
            },
            { mountTo: fakeBody as unknown as HTMLElement },
        );
        hud.setVisible(true);
        expect(hud.isVisible()).toBe(true);

        const summary = makeSummary({
            popularity: 85,
            tier: 'Thriving',
            economySpeedMultiplier: 1.25,
            damagedWalls: 2,
            siegeAlertActive: true,
            firstDamagedFortPos: { x: 640, y: 480 },
        });
        hud.update({
            localPlayerIndex: 0,
            resources: 120,
            castleManager: { FEAST_COST_GOLD: 60, getStrongholdSummary: () => summary },
        });

        const root = hud.root as unknown as FakeElement;
        expect(root.classList.contains('is-siege')).toBe(true);
        expect(root.textContent).toContain('THRIVING 85%');
        expect(root.textContent).toContain('+25% ECO');
        expect(root.textContent).toContain('BREACH x2');

        root.findByAttr('data-shc-action', 'open-castle-modal')?.click();
        expect(onOpenCastleModal).toHaveBeenCalledTimes(1);

        root.findByAttr('data-shc-action', 'rations-up')?.click();
        expect(onSetRationLevel).toHaveBeenCalledWith(3);

        root.findByAttr('data-shc-action', 'rations-down')?.click();
        expect(onSetRationLevel).toHaveBeenCalledWith(1);

        root.findByAttr('data-shc-action', 'tax-up')?.click();
        expect(onSetTaxRate).toHaveBeenCalledWith(2);

        root.findByAttr('data-shc-action', 'tax-down')?.click();
        expect(onSetTaxRate).toHaveBeenCalledWith(-2);

        root.findByAttr('data-shc-action', 'host-feast')?.click();
        expect(onHostRoyalFeast).toHaveBeenCalledTimes(1);

        root.findByAttr('data-shc-action', 'focus-breach')?.click();
        expect(onFocusPosition).toHaveBeenCalledWith(640, 480);

        root.findByAttr('data-shc-action', 'toggle-lockdown')?.click();
        expect(onToggleLockdown).toHaveBeenCalledWith(true);

        root.findByAttr('data-shc-action', 'ignite-pitch')?.click();
        expect(onIgnitePitch).toHaveBeenCalledTimes(1);

        // Collapse to compact header-only strip
        root.findByAttr('data-shc-action', 'toggle-collapse')?.click();
        expect(root.classList.contains('is-compact')).toBe(true);
        expect(root.findByAttr('data-shc-action', 'host-feast')).toBeNull();
        expect(root.findByAttr('data-shc-action', 'open-castle-modal')).not.toBeNull();

        hud.destroy();
        expect(fakeBody.children.length).toBe(0);
    });
});
