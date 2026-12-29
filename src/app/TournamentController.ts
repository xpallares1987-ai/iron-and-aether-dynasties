import type { Game } from '../Game';
import type { MatchEndResult } from '../core/matchResult';
import { AITournamentManager, type TournamentMatchId } from '../tournament/AITournamentManager';
import { AITournamentModal } from '../tournament/AITournamentModal';

export interface TournamentControllerOptions {
    mainMenuEl: HTMLElement | null;
    hideMatchOverlays: () => void;
    onOpenModal?: () => void;
}

/**
 * Coordinates the AI vs AI Tournament Bracket lifecycle with Game and Main Menu:
 * launches live spectator matches, resolves winners automatically when matches finish,
 * and offers one-click return to the advancing bracket.
 */
export class TournamentController {
    public readonly manager: AITournamentManager;
    public readonly modal: AITournamentModal;
    private readonly game: Game;
    private readonly options: TournamentControllerOptions;

    constructor(game: Game, options: TournamentControllerOptions) {
        this.game = game;
        this.options = options;
        this.manager = new AITournamentManager();
        this.modal = new AITournamentModal(this.manager, {
            onWatchLiveMatch: (matchId) => this.launchLiveMatch(matchId),
            onPlayClick: () => this.game.audio.playUIClick(),
        });

        const openBtn = document.getElementById('open-ai-tournament-btn');
        if (openBtn) {
            openBtn.addEventListener('click', () => {
                this.game.audio.playUIClick();
                this.openBracket();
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
                this.modal.open();
            });
        }
    }

    public openBracket(bannerMessage?: string): void {
        this.options.onOpenModal?.();
        this.modal.open(bannerMessage);
    }

    public launchLiveMatch(matchId: TournamentMatchId): boolean {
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
        if (this.manager.getActiveMatch()) {
            this.manager.cancelActiveLiveMatch();
        }
        const returnBracketBtn = document.getElementById('return-tournament-btn');
        if (returnBracketBtn) returnBracketBtn.style.display = 'none';
    }
}
