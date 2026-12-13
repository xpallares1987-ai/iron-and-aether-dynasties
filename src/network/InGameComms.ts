import type { PeerConnection } from './PeerConnection';
import type { ChatMessagePayload, TacticalPingPayload, TacticalPingType } from './NetworkTypes';
import type { Game } from '../Game';
import { escapeHtml, safeColor } from './sanitize';

export class InGameComms {
    private game: Game;
    public peerConn: PeerConnection | null = null;
    public isHost: boolean = false;
    public localPlayerName: string = 'Player';
    public localPlayerColor: string = '#3b82f6';

    private chatOverlayElem!: HTMLElement;
    private chatLogElem!: HTMLElement;
    private chatInputElem!: HTMLInputElement;
    private pingBadgeElem!: HTMLElement;
    private lagModalElem!: HTMLElement;
    private activePings: { x: number; y: number; type: TacticalPingType; color: string; startTime: number; duration: number }[] = [];

    public isChatOpen: boolean = false;

    constructor(game: Game) {
        this.game = game;
        this.initDOM();
        this.setupKeyListeners();
    }

    public init(peerConn: PeerConnection | null, isHost: boolean, playerName: string, playerColor: string) {
        this.peerConn = peerConn;
        this.isHost = isHost;
        this.localPlayerName = playerName;
        this.localPlayerColor = playerColor;
        this.chatLogElem.innerHTML = '';
        this.pingBadgeElem.classList.toggle('hidden', !peerConn);
    }

    private initDOM() {
        // 1. In-game Chat Container
        this.chatOverlayElem = document.createElement('div');
        this.chatOverlayElem.id = 'ingame-chat-container';
        this.chatOverlayElem.className = 'ingame-chat-box hidden';
        this.chatOverlayElem.innerHTML = `
            <div id="chat-messages-log" class="chat-log"></div>
            <div class="chat-input-row">
                <span class="chat-prompt">[All]:</span>
                <input type="text" id="chat-input-field" class="chat-input" placeholder="Press Enter to send message..." maxlength="140" />
            </div>
        `;
        document.body.appendChild(this.chatOverlayElem);

        this.chatLogElem = this.chatOverlayElem.querySelector('#chat-messages-log') as HTMLElement;
        this.chatInputElem = this.chatOverlayElem.querySelector('#chat-input-field') as HTMLInputElement;

        // 2. Ping HUD Badge
        this.pingBadgeElem = document.createElement('div');
        this.pingBadgeElem.id = 'net-ping-badge';
        this.pingBadgeElem.className = 'net-ping-badge hidden';
        this.pingBadgeElem.innerHTML = `<span>📶</span> <span id="net-ping-val">35ms</span>`;
        document.body.appendChild(this.pingBadgeElem);

        // 3. Lag Waiting Modal
        this.lagModalElem = document.createElement('div');
        this.lagModalElem.id = 'net-lag-modal';
        this.lagModalElem.className = 'editor-modal-overlay hidden';
        this.lagModalElem.innerHTML = `
            <div class="editor-modal-box" style="width: 380px; text-align: center; padding: 25px;">
                <div style="font-size: 2.5rem; animation: spin 2s linear infinite; display: inline-block;">⏳</div>
                <h3 style="color: #fbbf24; margin: 12px 0 6px 0;">Waiting for other player...</h3>
                <p style="color: #cbd5e1; font-size: 0.85rem; margin-bottom: 15px;">Network synchronization in progress. Match will resume automatically.</p>
                <div style="font-size: 0.75rem; color: #9ca3af;">Timeout in <span id="lag-timeout-counter">25</span>s</div>
            </div>
        `;
        document.body.appendChild(this.lagModalElem);
    }

    private setupKeyListeners() {
        window.addEventListener('keydown', (e) => {
            if (!this.game.isPlaying) return;

            if (e.key === 'Enter') {
                if (this.isChatOpen) {
                    this.sendChatMessage();
                    this.closeChat();
                } else {
                    this.openChat();
                }
                e.preventDefault();
            } else if (e.key === 'Escape' && this.isChatOpen) {
                this.closeChat();
                e.preventDefault();
            }
        });
    }

    public openChat() {
        this.isChatOpen = true;
        this.chatOverlayElem.classList.remove('hidden');
        this.chatInputElem.focus();
    }

    public closeChat() {
        this.isChatOpen = false;
        this.chatInputElem.value = '';
        this.chatInputElem.blur();
        // Hide after short delay if no new messages
        setTimeout(() => {
            if (!this.isChatOpen) {
                this.chatOverlayElem.classList.add('hidden');
            }
        }, 4000);
    }

    private sendChatMessage() {
        const text = this.chatInputElem.value.trim();
        if (!text) return;

        const payload: ChatMessagePayload = {
            senderId: this.peerConn?.peerId || 'Local',
            senderName: this.localPlayerName,
            senderColor: this.localPlayerColor,
            message: text,
            channel: 'all',
            timestamp: Date.now()
        };

        // Display locally
        this.displayChatMessage(payload);

        // Send over network
        this.peerConn?.sendPacket({
            type: 'CHAT_MESSAGE',
            payload
        });

        // Record in replay
        this.game.replayManager?.recordChat(payload.senderName, payload.senderColor, payload.message, this.game.gameTime * 1000);
    }

    /** Tells the peer this player paused or resumed (multiplayer pause is shared). */
    public broadcastPause(isPaused: boolean) {
        this.peerConn?.sendPacket({ type: 'PLAYER_PAUSE', isPaused, requestedBy: this.localPlayerName });
    }

    /** A local-only notice in the chat log (pause, desync, disconnect). */
    public showSystemMessage(message: string) {
        this.displayChatMessage({
            senderId: 'System',
            senderName: 'System',
            senderColor: '#fbbf24',
            message,
            channel: 'all',
            timestamp: Date.now()
        });
    }

    public displayChatMessage(payload: ChatMessagePayload) {
        this.chatOverlayElem.classList.remove('hidden');
        const item = document.createElement('div');
        item.className = 'chat-message-row';
        item.innerHTML = `
            <strong style="color: ${safeColor(payload.senderColor)};">${escapeHtml(payload.senderName)}:</strong>
            <span>${escapeHtml(payload.message)}</span>
        `;
        this.chatLogElem.appendChild(item);
        this.chatLogElem.scrollTop = this.chatLogElem.scrollHeight;

        this.game.audio.playUIClick();

        if (!this.isChatOpen) {
            setTimeout(() => {
                if (!this.isChatOpen) {
                    this.chatOverlayElem.classList.add('hidden');
                }
            }, 6000);
        }
    }

    public triggerTacticalPing(worldX: number, worldY: number, pingType: TacticalPingType = 'attack') {
        const payload: TacticalPingPayload = {
            senderName: this.localPlayerName,
            senderColor: this.localPlayerColor,
            x: worldX,
            y: worldY,
            pingType,
            timestamp: Date.now()
        };

        this.displayTacticalPing(payload);
        this.peerConn?.sendPacket({
            type: 'TACTICAL_PING',
            payload
        });
    }

    public displayTacticalPing(payload: TacticalPingPayload) {
        const pingColor = payload.pingType === 'attack' ? '#ef4444' 
            : payload.pingType === 'defend' ? '#3b82f6' 
            : payload.pingType === 'retreat' ? '#eab308' 
            : '#f97316';

        this.activePings.push({
            x: payload.x,
            y: payload.y,
            type: payload.pingType,
            color: pingColor,
            startTime: Date.now(),
            duration: 3500
        });

        // Play alert sound
        this.game.audio.playSpatial('alert', payload.x, payload.y, this.game.camera.x, this.game.camera.y);

        // Mini-map notification toast
        const label = payload.pingType === 'attack' ? '⚔️ Attack Here!' 
            : payload.pingType === 'defend' ? '🛡️ Defend Here!' 
            : payload.pingType === 'retreat' ? '🏃 Retreat!' 
            : '⚠️ Warning!';

        this.displayChatMessage({
            senderId: '',
            senderName: payload.senderName,
            senderColor: payload.senderColor,
            message: `Ping: ${label} (${Math.round(payload.x)}, ${Math.round(payload.y)})`,
            channel: 'team',
            timestamp: Date.now()
        });
    }

    public updatePingBadge(pingMs: number) {
        const valElem = this.pingBadgeElem.querySelector('#net-ping-val');
        if (valElem) {
            valElem.textContent = `${pingMs}ms`;
            if (pingMs < 70) this.pingBadgeElem.style.color = '#22c55e';
            else if (pingMs < 150) this.pingBadgeElem.style.color = '#f59e0b';
            else this.pingBadgeElem.style.color = '#ef4444';
        }
    }

    public setLagModalVisible(visible: boolean) {
        this.lagModalElem.classList.toggle('hidden', !visible);
    }

    public renderPings(ctx: CanvasRenderingContext2D, cameraX: number, cameraY: number, scale: number) {
        const now = Date.now();
        this.activePings = this.activePings.filter(p => now - p.startTime < p.duration);

        for (const p of this.activePings) {
            const elapsed = (now - p.startTime) / 1000;
            const progress = (now - p.startTime) / p.duration;
            const screenX = p.x * scale + cameraX;
            const screenY = p.y * scale + cameraY;

            const radius = (15 + (elapsed % 1.0) * 45) * scale;
            const alpha = Math.max(0, 1 - progress);

            ctx.save();
            ctx.strokeStyle = p.color;
            ctx.lineWidth = 3;
            ctx.globalAlpha = alpha;
            ctx.beginPath();
            ctx.arc(screenX, screenY, radius, 0, Math.PI * 2);
            ctx.stroke();

            // Center icon
            ctx.fillStyle = p.color;
            ctx.font = `bold ${Math.round(14 * scale)}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const icon = p.type === 'attack' ? '⚔️' : p.type === 'defend' ? '🛡️' : p.type === 'retreat' ? '🏃' : '⚠️';
            ctx.fillText(icon, screenX, screenY);
            ctx.restore();
        }
    }
}
