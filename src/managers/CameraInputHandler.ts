import type { Game } from '../Game';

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

    constructor(game: Game, canvas: HTMLCanvasElement) {
        this.game = game;
        this.canvas = canvas;
        this.setupWheelListener();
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
        this.game.camera.x = this.game.initialCameraX + dx;
        this.game.camera.y = this.game.initialCameraY + dy;
        this.game.renderManager.worldContainer.position.set(this.game.camera.x, this.game.camera.y);
    }

    private setupWheelListener(): void {
        this.canvas.addEventListener('wheel', (e) => {
            e.preventDefault();
            const zoomFactor = 1.1;
            const direction = e.deltaY > 0 ? -1 : 1;

            const prevScale = this.game.camera.scale;
            let scale = this.game.camera.scale * Math.pow(zoomFactor, direction);
            scale = Math.max(0.08, Math.min(scale, 3.5));

            const mouseX = e.clientX;
            const mouseY = e.clientY;

            const wx = (mouseX - this.game.camera.x) / prevScale;
            const wy = (mouseY - this.game.camera.y) / prevScale;

            this.game.camera.x = mouseX - wx * scale;
            this.game.camera.y = mouseY - wy * scale;
            this.game.camera.scale = scale;

            this.game.renderManager.worldContainer.scale.set(this.game.camera.scale);
            this.game.renderManager.worldContainer.position.set(this.game.camera.x, this.game.camera.y);
            this.game.mapNeedsRedraw = true;
        }, { passive: false });
    }
}
