import type { Game } from '../Game';
import type { MatchEndResult } from '../core/matchResult';
import type { ModalClosable } from '../core/HotkeyRouter';
import type { AITournamentManager, TournamentMatchId } from '../tournament/AITournamentManager';
import type { AITournamentModal } from '../tournament/AITournamentModal';

export interface TournamentControllerOptions {
    mainMenuEl: HTMLElement | null;
    hideMatchOverlays: () => void;
    onOpenModal?: () => void;
}

export interface LazyTournamentModalHandle extends ModalClosable {
    readonly overlayEl: HTMLElement | null;
    open(bannerMessage?: string): Promise<void>;
}

/**
 * Coordinates the AI vs AI Tournament Bracket lifecycle with Game and Main Menu:
 * dynamically loads the tournament manager and modal on first open, launches live
 * spectator matches, and resolves winners automatically when matches finish.
 */
export class TournamentController {
    public manager: AITournamentManager | null = null;
    public readonly modal: LazyTournamentModalHandle;
    private modalInstance: AITournamentModal | null = null;
    private loading: Promise<{ manager: AITournamentManager; modal: AITournamentModal }> | null = null;
    private readonly game: Game;
    private readonly options: TournamentControllerOptions;

    constructor(game: Game, options: TournamentControllerOptions) {
        this.game = game;
        this.options = options;

        this.modal = {
            get overlayEl(): HTMLElement | null {
                return self.modalInstance?.overlayEl ?? null;
            },
            isOpen: () => this.modalInstance?.isOpen() ?? false,
            close: () => {
                this.modalInstance?.close();
            },
            open: (bannerMessage?: string) => this.openBracket(bannerMessage),
        };
        const self = this;

        const openBtn = document.getElementById('open-ai-tournament-btn');
        if (openBtn) {
            openBtn.addEventListener('click', () => {
                this.game.audio.playUIClick();
                void this.openBracket();
            });
            openBtn.addEventListener('mouseenter', () => this.game.audio.playUIHover());
        }

        const returnBracketBtn = document.getElementById('return-tournament-btn');
        if (returnBracketBtn) {
            returnBracketBtn.addEventListener('click', () => {
                this.game.audio.playUIClick();
                this.game.quitToMenu();
                this.options.hideMatchOverlays();
                this.options.mainMenuEl?.classList.remove('hidden');
                void this.openBracket();
            });
        }
    }

    private ensureLoaded(): Promise<{ manager: AITournamentManager; modal: AITournamentModal }> {
        if (this.manager && this.modalInstance) {
            return Promise.resolve({ manager: this.manager, modal: this.modalInstance });
        }
        if (!this.loading) {
            this.loading = Promise.all([
                import('../tournament/AITournamentManager'),
                import('../tournament/AITournamentModal'),
            ])
                .then(([{ AITournamentManager: MgrClass }, { AITournamentModal: ModalClass }]) => {
                    this.manager = new MgrClass();
                    this.modalInstance = new ModalClass(this.manager, {
                        onWatchLiveMatch: (matchId) => this.launchLiveMatch(matchId),
                        onPlayClick: () => this.game.audio.playUIClick(),
                    });
                    return { manager: this.manager, modal: this.modalInstance };
                })
                .catch((err) => {
                    this.loading = null;
                    throw err;
                });
        }
        return this.loading;
    }

    public openBracket(bannerMessage?: string): Promise<void> {
        this.options.onOpenModal?.();
        return this.ensureLoaded().then(({ modal }) => {
            modal.open(bannerMessage);
        });
    }

    public launchLiveMatch(matchId: TournamentMatchId): boolean {
        if (!this.manager) return false;
        const scenario = this.manager.prepareLiveMatch(matchId);
        if (!scenario) return false;
        this.options.mainMenuEl?.classList.add('hidden');
        this.options.hideMatchOverlays();
        this.game.startGame(scenario);
        return true;
    }

    /**
     * Called when a match ends in Game. If a tournament live match was active,
     * records its winner in the bracket and configures the "Return to Tournament Bracket" button.
     */
    public handleMatchEnded(result: MatchEndResult): {
        wasTournamentMatch: boolean;
        headline?: string;
        detail?: string;
    } {
        const returnBracketBtn = document.getElementById('return-tournament-btn');
        if (!this.manager) {
            if (returnBracketBtn) returnBracketBtn.style.display = 'none';
            return { wasTournamentMatch: false };
        }
        const active = this.manager.getActiveMatch();
        if (!active) {
            if (returnBracketBtn) returnBracketBtn.style.display = 'none';
            return { wasTournamentMatch: false };
        }

        const resolved = this.manager.resolveActiveMatchFromGameOver(
            result.losingFaction,
            result.gameTime,
            this.game.killsBlue,
            this.game.killsRed,
        );

        if (returnBracketBtn) returnBracketBtn.style.display = 'inline-flex';
        const state = this.manager.getState();
        const winner = resolved?.winnerFaction ?? 'Unknown';
        const isFinal = resolved?.id === 'final';
        return {
            wasTournamentMatch: true,
            headline: isFinal ? `${winner.toUpperCase()} CHAMPION` : `${winner.toUpperCase()} ADVANCES`,
            detail: isFinal
                ? `${winner} won the Grand Final on ${state.mapName}.`
                : `${resolved?.label ?? 'Match'} complete — ${winner} advances to the Grand Final.`,
        };
    }

    public handleQuitToMenu(): void {
        if (this.manager?.getActiveMatch()) {
            this.manager.cancelActiveLiveMatch();
        }
        const returnBracketBtn = document.getElementById('return-tournament-btn');
        if (returnBracketBtn) returnBracketBtn.style.display = 'none';
    }
}
