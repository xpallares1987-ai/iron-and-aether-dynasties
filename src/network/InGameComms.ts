import type { PeerConnection } from './PeerConnection';
import type { ChatMessagePayload, TacticalPingPayload, TacticalPingType } from './NetworkTypes';
import type { Game } from '../Game';
import { safeColor } from './sanitize';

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
        this.chatLogElem.replaceChildren();
        this.pingBadgeElem.classList.toggle('hidden', !peerConn);
    }

    private initDOM() {
        // 1. In-game Chat Container
        this.chatOverlayElem = document.createElement('div');
        this.chatOverlayElem.id = 'ingame-chat-container';
        this.chatOverlayElem.className = 'ingame-chat-box hidden';

        this.chatLogElem = document.createElement('div');
        this.chatLogElem.id = 'chat-messages-log';
        this.chatLogElem.className = 'chat-log';

        const inputRow = document.createElement('div');
        inputRow.className = 'chat-input-row';

        const promptSpan = document.createElement('span');
        promptSpan.className = 'chat-prompt';
        promptSpan.textContent = '[All]:';

        this.chatInputElem = document.createElement('input');
        this.chatInputElem.type = 'text';
        this.chatInputElem.id = 'chat-input-field';
        this.chatInputElem.className = 'chat-input';
        this.chatInputElem.placeholder = 'Press Enter to send message...';
        this.chatInputElem.maxLength = 140;

        inputRow.append(promptSpan, this.chatInputElem);
        this.chatOverlayElem.append(this.chatLogElem, inputRow);
        document.body.appendChild(this.chatOverlayElem);

        // 2. Ping HUD Badge
        this.pingBadgeElem = document.createElement('div');
        this.pingBadgeElem.id = 'net-ping-badge';
        this.pingBadgeElem.className = 'net-ping-badge hidden';

        const pingIcon = document.createElement('span');
        pingIcon.textContent = '📶';
        const pingVal = document.createElement('span');
        pingVal.id = 'net-ping-val';
        pingVal.textContent = '35ms';
        this.pingBadgeElem.append(pingIcon, document.createTextNode(' '), pingVal);
        document.body.appendChild(this.pingBadgeElem);

        // 3. Lag Waiting Modal
        this.lagModalElem = document.createElement('div');
        this.lagModalElem.id = 'net-lag-modal';
        this.lagModalElem.className = 'editor-modal-overlay hidden';

        const lagBox = document.createElement('div');
        lagBox.className = 'editor-modal-box';
        lagBox.style.width = '380px';
        lagBox.style.textAlign = 'center';
        lagBox.style.padding = '25px';

        const spinner = document.createElement('div');
        spinner.textContent = '⏳';
        spinner.style.fontSize = '2.5rem';
        spinner.style.animation = 'spin 2s linear infinite';
        spinner.style.display = 'inline-block';

        const title = document.createElement('h3');
        title.textContent = 'Waiting for other player...';
        title.style.color = '#fbbf24';
        title.style.margin = '12px 0 6px 0';

        const desc = document.createElement('p');
        desc.textContent = 'Network synchronization in progress. Match will resume automatically.';
        desc.style.color = '#cbd5e1';
        desc.style.fontSize = '0.85rem';
        desc.style.marginBottom = '15px';

        const timeoutRow = document.createElement('div');
        timeoutRow.style.fontSize = '0.75rem';
        timeoutRow.style.color = '#9ca3af';
        const timeoutCounter = document.createElement('span');
        timeoutCounter.id = 'lag-timeout-counter';
        timeoutCounter.textContent = '25';
        timeoutRow.append(document.createTextNode('Timeout in '), timeoutCounter, document.createTextNode('s'));

        lagBox.append(spinner, title, desc, timeoutRow);
        this.lagModalElem.appendChild(lagBox);
        document.body.appendChild(this.lagModalElem);
    }

    private hideTimer: number | null = null;

    private isTypingInExternalInput(target: EventTarget | null): boolean {
        if (!(target instanceof HTMLElement)) return false;
        if (target === this.chatInputElem) return false;
        const tag = target.tagName;
        return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    }

    private setupKeyListeners() {
        window.addEventListener('keydown', (e) => {
            if (!this.game.isPlaying || this.game.isPaused) return;
            if (!this.isChatOpen && this.isTypingInExternalInput(e.target)) return;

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
        if (this.hideTimer !== null) {
            window.clearTimeout(this.hideTimer);
            this.hideTimer = null;
        }
        this.isChatOpen = true;
        this.chatOverlayElem.classList.remove('hidden');
        this.chatInputElem.focus();
    }

    public closeChat() {
        this.isChatOpen = false;
        this.chatInputElem.value = '';
        this.chatInputElem.blur();
        if (this.hideTimer !== null) {
            window.clearTimeout(this.hideTimer);
        }
        // Hide after short delay if no new messages
        this.hideTimer = window.setTimeout(() => {
            this.hideTimer = null;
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

        const senderEl = document.createElement('strong');
        senderEl.style.color = safeColor(payload.senderColor);
        senderEl.textContent = `${payload.senderName}:`;

        const msgEl = document.createElement('span');
        msgEl.textContent = payload.message;

        item.append(senderEl, document.createTextNode(' '), msgEl);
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
