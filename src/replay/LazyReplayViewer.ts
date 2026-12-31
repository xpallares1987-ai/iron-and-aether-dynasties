import type { Game } from '../Game';
import type { ReplayData } from './ReplayTypes';
import type { ReplayViewer, ReplayViewerCallbacks } from './ReplayViewer';

/**
 * Lightweight synchronous facade over `ReplayViewer` that defers loading the
 * Replay Theater & playback scrubber bundle until the user opens the library
 * or starts watching a replay.
 */
export class LazyReplayViewer {
    private readonly game: Game;
    private readonly callbacks: ReplayViewerCallbacks;
    private instance: ReplayViewer | null = null;
    private loading: Promise<ReplayViewer> | null = null;

    constructor(game: Game, callbacks: ReplayViewerCallbacks) {
        this.game = game;
        this.callbacks = callbacks;
    }

    public get isActive(): boolean {
        return this.instance ? this.instance.isActive : false;
    }

    private ensureLoaded(): Promise<ReplayViewer> {
        if (this.instance) return Promise.resolve(this.instance);
        if (!this.loading) {
            this.loading = import('./ReplayViewer')
                .then(({ ReplayViewer: ViewerClass }) => {
                    this.instance = new ViewerClass(this.game, this.callbacks);
                    return this.instance;
                })
                .catch((err) => {
                    this.loading = null;
                    throw err;
                });
        }
        return this.loading;
    }

    public openLibraryModal(): Promise<void> {
        return this.ensureLoaded().then((viewer) => viewer.openLibraryModal());
    }

    public startPlayback(replay: ReplayData): Promise<void> {
        return this.ensureLoaded().then((viewer) => viewer.startPlayback(replay));
    }

    public startPlaybackAt(
        replay: ReplayData,
        timestampMs: number,
        focusX?: number,
        focusY?: number,
    ): Promise<void> {
        return this.ensureLoaded().then((viewer) =>
            viewer.startPlaybackAt(replay, timestampMs, focusX, focusY),
        );
    }

    public stopPlayback(): void {
        this.instance?.stopPlayback();
    }

    public update(dtMs: number): void {
        this.instance?.update(dtMs);
    }

    public applyTurn(turn: number): void {
        this.instance?.applyTurn(turn);
    }
}
