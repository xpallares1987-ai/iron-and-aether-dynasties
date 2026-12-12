import type { Game } from '../Game';
import { clampTilt, pannedCamera, wrapYaw, zoomCameraAt } from '../core/CameraView';

/** Keys that steer the 3D camera rig (held keys rotate/tilt smoothly). */
const RIG_KEYS = new Set(['Comma', 'Period', 'PageUp', 'PageDown', 'Home']);
const YAW_SPEED = Math.PI / 2;   // rad/s while a rotate key is held
const TILT_SPEED = 0.6;          // tilt units/s while a tilt key is held
const DRAG_YAW_PER_PX = 0.006;
const DRAG_TILT_PER_PX = 0.003;

export class CameraInputHandler {
    private game: Game;
    private canvas: HTMLCanvasElement;

    public initialPinchDist: number = 0;
    public initialScale: number = 1;
    public isPanning: boolean = false;
    public pointerDownX: number = 0;
    public pointerDownY: number = 0;
    public isDragging: boolean = false;
    public activePointers: Map<number, { x: number, y: number }> = new Map();

    private rigKeys = new Set<string>();
    private rigResetting = false;
    private rigDragPointer = -1;
    private rigDragLastX = 0;
    private rigDragLastY = 0;

    constructor(game: Game, canvas: HTMLCanvasElement) {
        this.game = game;
        this.canvas = canvas;
        this.setupWheelListener();
        this.setupRigListeners();
    }

    // ---- 3D camera rig (yaw / tilt) -------------------------------------------------------

    private get rigAvailable(): boolean {
        return !!this.game.renderManager?.is3DEnabled && this.game.isPlaying;
    }

    public rotateCameraRig(dYaw: number): void {
        if (!this.rigAvailable) return;
        this.game.cameraRig.yaw = wrapYaw(this.game.cameraRig.yaw + dYaw);
        this.rigResetting = false;
    }

    public tiltCameraRig(dTilt: number): void {
        if (!this.rigAvailable) return;
        this.game.cameraRig.tilt = clampTilt(this.game.cameraRig.tilt + dTilt);
        this.rigResetting = false;
    }

    /** Smoothly returns to the classic north-up, top-down view. */
    public resetCameraRig(): void {
        this.rigResetting = true;
    }

    /** Per-frame: applies held rig keys and the reset animation. */
    public updateCameraRig(dt: number): void {
        const rig = this.game.cameraRig;
        if (!this.rigAvailable) { this.rigKeys.clear(); return; }
        if (this.rigKeys.has('Comma')) this.rotateCameraRig(-YAW_SPEED * dt);
        if (this.rigKeys.has('Period')) this.rotateCameraRig(YAW_SPEED * dt);
        if (this.rigKeys.has('PageUp')) this.tiltCameraRig(TILT_SPEED * dt);
        if (this.rigKeys.has('PageDown')) this.tiltCameraRig(-TILT_SPEED * dt);
        if (this.rigResetting) {
            const f = Math.min(1, dt * 8);
            rig.yaw = Math.abs(rig.yaw) < 0.002 ? 0 : rig.yaw * (1 - f);
            rig.tilt = Math.abs(1 - rig.tilt) < 0.002 ? 1 : rig.tilt + (1 - rig.tilt) * f;
            if (rig.yaw === 0 && rig.tilt === 1) this.rigResetting = false;
        }
    }

    /** Middle-mouse drag: horizontal rotates, vertical tilts. Returns true when consumed. */
    public beginRigDrag(e: PointerEvent): boolean {
        if (e.button !== 1 || !this.rigAvailable) return false;
        this.rigDragPointer = e.pointerId;
        this.rigDragLastX = e.clientX;
        this.rigDragLastY = e.clientY;
        return true;
    }

    public moveRigDrag(e: PointerEvent): boolean {
        if (e.pointerId !== this.rigDragPointer) return false;
        const dx = e.clientX - this.rigDragLastX;
        const dy = e.clientY - this.rigDragLastY;
        this.rigDragLastX = e.clientX;
        this.rigDragLastY = e.clientY;
        this.rotateCameraRig(dx * DRAG_YAW_PER_PX);
        this.tiltCameraRig(-dy * DRAG_TILT_PER_PX);
        return true;
    }

    public endRigDrag(e: PointerEvent): boolean {
        if (e.pointerId !== this.rigDragPointer) return false;
        this.rigDragPointer = -1;
        return true;
    }

    private setupRigListeners(): void {
        // Stop the browser's middle-click autoscroll over the game canvas.
        this.canvas.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });
        window.addEventListener('keydown', (e) => {
            if (!RIG_KEYS.has(e.code) || !this.rigAvailable) return;
            const t = e.target as HTMLElement | null;
            if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
            e.preventDefault();
            if (e.code === 'Home') this.resetCameraRig();
            else this.rigKeys.add(e.code);
        });
        window.addEventListener('keyup', (e) => { this.rigKeys.delete(e.code); });
        window.addEventListener('blur', () => { this.rigKeys.clear(); });
    }

    public handlePinchStart(): void {
        if (this.activePointers.size === 2) {
            const pts = Array.from(this.activePointers.values());
            const dx = pts[0].x - pts[1].x;
            const dy = pts[0].y - pts[1].y;
            this.initialPinchDist = Math.sqrt(dx * dx + dy * dy);
            this.initialScale = this.game.camera.scale;
            this.isPanning = false;
            this.game.selectionBox.active = false;
        }
    }

    public handlePinchMove(): boolean {
        if (this.activePointers.size === 2) {
            const pts = Array.from(this.activePointers.values());
            const dx = pts[0].x - pts[1].x;
            const dy = pts[0].y - pts[1].y;
            const dist = Math.sqrt(dx * dx + dy * dy);

            let scale = this.initialScale * (dist / this.initialPinchDist);
            scale = Math.max(0.08, Math.min(scale, 3.5));

            this.game.camera.scale = scale;
            this.game.renderManager.worldContainer.scale.set(this.game.camera.scale);
            this.game.mapNeedsRedraw = true;
            return true;
        }
        return false;
    }

    public handlePanning(clientX: number, clientY: number): void {
        const dx = clientX - this.pointerDownX;
        const dy = clientY - this.pointerDownY;
        if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
            this.isDragging = true;
        }
        const p = pannedCamera(this.game.activeCameraRig, this.game.initialCameraX, this.game.initialCameraY, dx, dy);
        this.game.camera.x = p.x;
        this.game.camera.y = p.y;
        this.game.renderManager.applyWorldTransform();
    }

    private setupWheelListener(): void {
        this.canvas.addEventListener('wheel', (e) => {
            e.preventDefault();
            const zoomFactor = 1.1;
            const direction = e.deltaY > 0 ? -1 : 1;

            let scale = this.game.camera.scale * Math.pow(zoomFactor, direction);
            scale = Math.max(0.08, Math.min(scale, 3.5));

            // Keep the ground point under the cursor fixed, whatever the yaw/tilt.
            zoomCameraAt(this.game.camera, this.game.activeCameraRig, e.clientX, e.clientY, scale, window.innerWidth, window.innerHeight);
            this.game.renderManager.applyWorldTransform();
            this.game.mapNeedsRedraw = true;
        }, { passive: false });
    }
}
