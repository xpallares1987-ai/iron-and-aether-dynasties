import { describe, it, expect } from 'vitest';
import {
    IDENTITY_RIG, clampTilt, isIdentityRig, pannedCamera, screenToWorld, viewBounds,
    uprightMatrix, viewCenter, worldToScreen, worldToScreenMatrix, wrapYaw, zoomCameraAt, type CameraRig,
} from '../CameraView';

const W = 1600, H = 900;

describe('CameraView', () => {
    it('identity rig reproduces the classic screen = world*scale + camera mapping', () => {
        const cam = { x: -320, y: 140, scale: 1.7 };
        const m = worldToScreenMatrix(cam, IDENTITY_RIG, W, H);
        expect(m.a).toBeCloseTo(1.7); expect(m.d).toBeCloseTo(1.7);
        expect(m.b).toBeCloseTo(0); expect(m.c).toBeCloseTo(0);
        expect(m.tx).toBeCloseTo(-320); expect(m.ty).toBeCloseTo(140);
        const w = screenToWorld(cam, IDENTITY_RIG, 500, 300, W, H);
        expect(w.x).toBeCloseTo((500 - cam.x) / cam.scale);
        expect(w.y).toBeCloseTo((300 - cam.y) / cam.scale);
    });

    it('screenToWorld inverts worldToScreen for rotated, tilted rigs', () => {
        const cam = { x: 200, y: -50, scale: 0.6 };
        const rig: CameraRig = { yaw: 0.9, tilt: 0.7 };
        const s = worldToScreen(cam, rig, 1234, 567, W, H);
        const w = screenToWorld(cam, rig, s.x, s.y, W, H);
        expect(w.x).toBeCloseTo(1234, 6);
        expect(w.y).toBeCloseTo(567, 6);
    });

    it('rotating keeps the view centre on the screen centre', () => {
        const cam = { x: 120, y: 80, scale: 1.3 };
        const c = viewCenter(cam, W, H);
        for (const yaw of [0, 0.5, -2, Math.PI]) {
            const s = worldToScreen(cam, { yaw, tilt: 0.6 }, c.x, c.y, W, H);
            expect(s.x).toBeCloseTo(W / 2);
            expect(s.y).toBeCloseTo(H / 2);
        }
    });

    it('panning keeps the grabbed ground point under the cursor', () => {
        const rig: CameraRig = { yaw: -1.1, tilt: 0.65 };
        const cam = { x: 40, y: 10, scale: 1.1 };
        const grab = screenToWorld(cam, rig, 700, 400, W, H);
        const p = pannedCamera(rig, cam.x, cam.y, 85, -42);
        const moved = { ...cam, x: p.x, y: p.y };
        const s = worldToScreen(moved, rig, grab.x, grab.y, W, H);
        expect(s.x).toBeCloseTo(785);
        expect(s.y).toBeCloseTo(358);
    });

    it('zooming keeps the ground point under the mouse fixed', () => {
        const rig: CameraRig = { yaw: 2.2, tilt: 0.8 };
        const cam = { x: -100, y: 60, scale: 1 };
        const before = screenToWorld(cam, rig, 1200, 200, W, H);
        zoomCameraAt(cam, rig, 1200, 200, 2.5, W, H);
        expect(cam.scale).toBe(2.5);
        const after = screenToWorld(cam, rig, 1200, 200, W, H);
        expect(after.x).toBeCloseTo(before.x);
        expect(after.y).toBeCloseTo(before.y);
    });

    it('view bounds contain every screen corner and grow when tilted', () => {
        const cam = { x: 0, y: 0, scale: 1 };
        const flat = viewBounds(cam, IDENTITY_RIG, W, H);
        expect(flat.minX).toBeCloseTo(0); expect(flat.minY).toBeCloseTo(0);
        expect(flat.maxX).toBeCloseTo(W); expect(flat.maxY).toBeCloseTo(H);
        const tilted = viewBounds(cam, { yaw: 0.4, tilt: 0.6 }, W, H);
        expect(tilted.maxY - tilted.minY).toBeGreaterThan(H);
    });

    it('helpers clamp and wrap', () => {
        expect(clampTilt(0.1)).toBe(0.55);
        expect(clampTilt(3)).toBe(1);
        expect(wrapYaw(Math.PI * 3)).toBeCloseTo(Math.PI);
        expect(wrapYaw(-Math.PI * 1.5)).toBeCloseTo(Math.PI / 2);
        expect(isIdentityRig({ yaw: 0, tilt: 1 })).toBe(true);
        expect(isIdentityRig({ yaw: 0.1, tilt: 1 })).toBe(false);
    });
    it('uprightMatrix cancels yaw and tilt so billboards only keep the zoom', () => {
        const cam = { x: 40, y: -60, scale: 1.3 };
        const rig: CameraRig = { yaw: -2.1, tilt: 0.62 };
        const m = worldToScreenMatrix(cam, rig, W, H);
        const u = uprightMatrix(rig);
        // (world linear) * (upright) must equal scale * identity.
        expect(m.a * u.a + m.c * u.b).toBeCloseTo(cam.scale);
        expect(m.a * u.c + m.c * u.d).toBeCloseTo(0);
        expect(m.b * u.a + m.d * u.b).toBeCloseTo(0);
        expect(m.b * u.c + m.d * u.d).toBeCloseTo(cam.scale);
        const id = uprightMatrix(IDENTITY_RIG);
        expect(id.a).toBeCloseTo(1); expect(id.d).toBeCloseTo(1);
        expect(id.b).toBeCloseTo(0); expect(id.c).toBeCloseTo(0);
    });
});
