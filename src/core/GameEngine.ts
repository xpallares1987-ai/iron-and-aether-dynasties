import { events } from './EventBus';

export interface GameEngineOptions {
    fixedDelta?: number;      // Fixed physics/logic step in seconds (default: 1/60)
    maxSubSteps?: number;     // Maximum sub-steps per frame to prevent spiral of death (default: 5)
    maxDeltaTime?: number;    // Maximum frame dt to consume in seconds (default: 0.25)
    onUpdateLogic: (fixedDt: number) => void;
    onRender: (dt: number, alpha: number) => void;
    onFrame?: (dt: number) => void;
}

export class GameEngine {
    public fixedDelta: number;
    public maxSubSteps: number;
    public maxDeltaTime: number;

    private accumulator: number = 0;
    private lastTime: number = 0;
    private rafId: number = 0;
    private isRunning: boolean = false;
    private isPaused: boolean = false;
    private gameSpeed: number = 1.0;

    private onUpdateLogic: (fixedDt: number) => void;
    private onRender: (dt: number, alpha: number) => void;
    private onFrame?: (dt: number) => void;

    constructor(options: GameEngineOptions) {
        this.fixedDelta = options.fixedDelta ?? (1 / 60);
        this.maxSubSteps = options.maxSubSteps ?? 5;
        this.maxDeltaTime = options.maxDeltaTime ?? 0.25;
        this.onUpdateLogic = options.onUpdateLogic;
        this.onRender = options.onRender;
        this.onFrame = options.onFrame;

        this.tick = this.tick.bind(this);
    }

    public start(): void {
        if (this.isRunning) return;
        this.isRunning = true;
        this.lastTime = performance.now();
        this.accumulator = 0;
        this.rafId = requestAnimationFrame(this.tick);
        events.emit('game:start');
    }

    public stop(): void {
        if (!this.isRunning) return;
        this.isRunning = false;
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
    }

    public pause(): void {
        this.isPaused = true;
        events.emit('game:pause', true);
    }

    public resume(): void {
        this.isPaused = false;
        this.lastTime = performance.now();
        events.emit('game:pause', false);
    }

    public togglePause(): boolean {
        if (this.isPaused) this.resume();
        else this.pause();
        return this.isPaused;
    }

    public setSpeed(speed: number): void {
        this.gameSpeed = Math.max(0.1, Math.min(8.0, speed));
        events.emit('game:speed', this.gameSpeed);
    }

    public getSpeed(): number {
        return this.gameSpeed;
    }

    public getIsPaused(): boolean {
        return this.isPaused;
    }

    public getIsRunning(): boolean {
        return this.isRunning;
    }

    /** Single step forward by fixedDelta when paused (debugging / replay inspection) */
    public step(): void {
        this.onUpdateLogic(this.fixedDelta);
        this.onRender(this.fixedDelta, 1.0);
    }

    private tick(time: number): void {
        if (!this.isRunning) return;

        let dt = (time - this.lastTime) / 1000;
        this.lastTime = time;

        // Clamp large delta-time spikes (e.g. user switched browser tabs)
        if (dt > this.maxDeltaTime) {
            dt = this.maxDeltaTime;
        }

        // Global per-frame hook (audio mixer, network polling, etc.)
        if (this.onFrame) {
            this.onFrame(dt);
        }

        if (!this.isPaused) {
            const scaledDt = dt * this.gameSpeed;
            this.accumulator += scaledDt;

            let subSteps = 0;
            while (this.accumulator >= this.fixedDelta && subSteps < this.maxSubSteps) {
                this.onUpdateLogic(this.fixedDelta);
                this.accumulator -= this.fixedDelta;
                subSteps++;
            }

            // If we hit the sub-step ceiling, discard remaining accumulator to avoid spiral of death
            if (subSteps >= this.maxSubSteps) {
                this.accumulator = 0;
            }
        }

        // Interpolation factor between last logic state and next logic state
        const alpha = this.isPaused ? 1.0 : (this.accumulator / this.fixedDelta);
        this.onRender(dt, alpha);

        this.rafId = requestAnimationFrame(this.tick);
    }
}
