import { PeerConnection } from './PeerConnection';
import type { PlayerSlot, LobbyStatePayload, ChatMessagePayload, NetworkPacket } from './NetworkTypes';
import { CustomMapStorage } from '../editor/CustomMapStorage';
import { PRESET_MAPS } from '../editor/PresetMaps';
import { safeColor } from './sanitize';

/** Crypto-backed random int in [0, maxExclusive) for ids and match seeds. */
function cryptoRandomInt(maxExclusive: number): number {
    const bytes = new Uint32Array(1);
    crypto.getRandomValues(bytes);
    return bytes[0] % maxExclusive;
}

const FACTION_OPTIONS: readonly { value: string; label: string }[] = [
    { value: 'Humans', label: 'Iron Concord (Humans)' },
    { value: 'Orcs', label: 'Ashen Clans (Orcs)' },
    { value: 'Undead', label: 'Pale Dominion (Undead)' },
    { value: 'NightElves', label: 'Verdant Wardens' },
];

export interface LobbyCallbacks {
    onStartGame: (lobbyState: LobbyStatePayload, seed: number, isHost: boolean) => void;
    onExitToMenu: () => void;
    /**
     * A packet arrived while a match is running. Lobby packets are not
     * handled by the lobby once the match has started.
     */
    onGamePacket?: (packet: NetworkPacket) => void;
    /** The connection dropped while a match was running. */
    onGameDisconnected?: (reason: string) => void;
    /** Round-trip time update, in milliseconds. */
    onPingUpdated?: (pingMs: number) => void;
}

export class LobbyUI {
    private container: HTMLElement;
    public peerConn: PeerConnection;
    private callbacks: LobbyCallbacks;

    public isHost: boolean = false;
    public roomCode: string = '';
    public localSlot: PlayerSlot;
    public remoteSlot: PlayerSlot | null = null;
    public currentLobbyState!: LobbyStatePayload;

    private chatMessages: ChatMessagePayload[] = [];
    /** True from GAME_START until the connection drops: packets go to the match. */
    public matchInProgress: boolean = false;

    constructor(peerConn: PeerConnection, callbacks: LobbyCallbacks) {
        this.peerConn = peerConn;
        this.callbacks = callbacks;

        let storedName: string | null = null;
        try {
            storedName = localStorage.getItem('rts_player_name');
        } catch {
            storedName = null;
        }
        this.localSlot = {
            id: 'p_' + cryptoRandomInt(36 ** 4).toString(36).padStart(4, '0'),
            name: storedName || 'Commander_' + (cryptoRandomInt(900) + 100),
            faction: 'Humans',
            heroType: 21,
            heroName: 'Paladin',
            color: '#3b82f6',
            isReady: false,
            isHost: false,
            pingMs: 0
        };

        this.container = document.createElement('div');
        this.container.id = 'multiplayer-lobby-overlay';
        this.container.className = 'editor-modal-overlay hidden';
        document.body.appendChild(this.container);

        this.setupPeerCallbacks();
    }

    private showNotice(message: string, isError = false): void {
        let banner = this.container.querySelector<HTMLDivElement>('#lobby-notice-banner');
        if (!banner) {
            banner = document.createElement('div');
            banner.id = 'lobby-notice-banner';
            banner.setAttribute('role', isError ? 'alert' : 'status');
            banner.style.cssText = 'position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:2000;padding:10px 18px;border-radius:8px;font-weight:600;box-shadow:0 6px 20px rgba(0,0,0,0.45);pointer-events:none;';
            this.container.appendChild(banner);
        }
        banner.style.background = isError ? '#991b1b' : '#065f46';
        banner.style.color = '#f8fafc';
        banner.style.border = isError ? '1px solid #f87171' : '1px solid #34d399';
        banner.textContent = message;
        banner.style.display = 'block';
        window.setTimeout(() => {
            if (banner && banner.textContent === message) banner.style.display = 'none';
        }, 4000);
    }

    private setupPeerCallbacks() {
        if (typeof this.peerConn?.setCallbacks !== 'function') return;
        this.peerConn.setCallbacks({
            onConnected: (_peerId, isHost) => {
                if (isHost) {
                    // Host sends full lobby state to guest
                    this.broadcastLobbyState();
                } else {
                    // Guest sends initial slot update to host
                    this.peerConn.sendPacket({
                        type: 'SLOT_UPDATE',
                        payload: this.localSlot
                    });
                }
                this.renderLobbyRoom();
            },
            onDisconnected: (reason) => {
                if (this.matchInProgress) {
                    this.matchInProgress = false;
                    this.remoteSlot = null;
                    this.callbacks.onGameDisconnected?.(reason || 'Connection lost');
                    return;
                }
                this.showNotice(`Multiplayer Disconnected: ${reason || 'Connection lost'}`, true);
                this.remoteSlot = null;
                this.renderLobbyRoom();
            },
            onPacket: (packet) => {
                this.handlePacket(packet);
            },
            onError: (err) => {
                this.showNotice(`Network Error: ${err}`, true);
            },
            onPingUpdated: (ping) => {
                this.localSlot.pingMs = ping;
                const pingElem = this.container.querySelector('#lobby-local-ping');
                if (pingElem) pingElem.textContent = `${ping}ms`;
                this.callbacks.onPingUpdated?.(ping);
            }
        });
    }

    public openMainMenu() {
        this.container.classList.remove('hidden');
        this.renderLobbySelect();
    }

    public close() {
        this.container.classList.add('hidden');
        this.peerConn.disconnect();
    }

    private createChatMessageRow(payload: ChatMessagePayload): HTMLElement {
        const row = document.createElement('div');
        row.className = 'chat-message-row';

        const sender = document.createElement('strong');
        sender.style.color = safeColor(payload.senderColor);
        sender.textContent = `${payload.senderName}:`;

        const text = document.createElement('span');
        text.textContent = payload.message;

        row.append(sender, document.createTextNode(' '), text);
        return row;
    }

    private createPlayerSlotCard(opts: {
        cardClass: string;
        badgeClass: string;
        badgeLabel: string;
        isReady: boolean;
        readyLabel: string;
        playerName: string;
        faction: string;
        heroName: string;
    }): HTMLElement {
        const card = document.createElement('div');
        card.className = `lobby-slot-card ${opts.cardClass}`;

        const header = document.createElement('div');
        header.className = 'slot-header';

        const badge = document.createElement('span');
        badge.className = `slot-badge ${opts.badgeClass}`;
        badge.textContent = opts.badgeLabel;

        const readyTag = document.createElement('span');
        readyTag.className = `slot-ready-tag${opts.isReady ? ' ready' : ''}`;
        readyTag.textContent = opts.readyLabel;

        header.append(badge, readyTag);

        const body = document.createElement('div');
        body.className = 'slot-body';

        const nameStrong = document.createElement('strong');
        nameStrong.textContent = opts.playerName;

        const factionInfo = document.createElement('div');
        factionInfo.className = 'slot-faction-info';

        const facSpan = document.createElement('span');
        const facVal = document.createElement('strong');
        facVal.textContent = opts.faction;
        facSpan.append(document.createTextNode('Faction: '), facVal);

        const heroSpan = document.createElement('span');
        const heroVal = document.createElement('strong');
        heroVal.textContent = opts.heroName;
        heroSpan.append(document.createTextNode('Hero: '), heroVal);

        factionInfo.append(facSpan, heroSpan);
        body.append(nameStrong, factionInfo);
        card.append(header, body);
        return card;
    }

    private renderLobbySelect() {
        const box = document.createElement('div');
        box.className = 'editor-modal-box';
        box.style.width = '500px';

        const header = document.createElement('div');
        header.className = 'editor-modal-header';

        const heading = document.createElement('h3');
        heading.textContent = '⚔️ Iron & Aether Multiplayer Lobby';

        const closeBtn = document.createElement('button');
        closeBtn.className = 'modal-close-btn';
        closeBtn.id = 'btn-close-lobby';
        closeBtn.textContent = '×';

        header.append(heading, closeBtn);

        const body = document.createElement('div');
        body.className = 'editor-modal-body';
        body.style.gap = '18px';
        body.style.padding = '25px';

        const nameGroup = document.createElement('div');
        nameGroup.className = 'form-group';
        const nameLabel = document.createElement('label');
        nameLabel.textContent = 'Commander Name';
        const nameInput = document.createElement('input');
        nameInput.type = 'text';
        nameInput.id = 'net-player-name';
        nameInput.className = 'editor-input';
        nameInput.value = this.localSlot.name;
        nameInput.maxLength = 20;
        nameGroup.append(nameLabel, nameInput);

        const actionsRow = document.createElement('div');
        actionsRow.style.display = 'flex';
        actionsRow.style.gap = '12px';
        actionsRow.style.marginTop = '10px';

        const hostBtn = document.createElement('button');
        hostBtn.id = 'btn-action-host';
        hostBtn.className = 'editor-btn primary-glow';
        hostBtn.style.flex = '1';
        hostBtn.style.padding = '14px';
        hostBtn.style.fontSize = '1rem';
        hostBtn.style.justifyContent = 'center';
        hostBtn.textContent = '🏰 Create Room';

        const joinViewBtn = document.createElement('button');
        joinViewBtn.id = 'btn-action-join-view';
        joinViewBtn.className = 'editor-btn';
        joinViewBtn.style.flex = '1';
        joinViewBtn.style.padding = '14px';
        joinViewBtn.style.fontSize = '1rem';
        joinViewBtn.style.justifyContent = 'center';
        joinViewBtn.textContent = '🚪 Join Room';

        actionsRow.append(hostBtn, joinViewBtn);

        const joinSection = document.createElement('div');
        joinSection.id = 'join-room-section';
        joinSection.className = 'hidden';
        joinSection.style.borderTop = '1px solid rgba(255,255,255,0.1)';
        joinSection.style.paddingTop = '15px';
        joinSection.style.marginTop = '5px';

        const codeGroup = document.createElement('div');
        codeGroup.className = 'form-group';
        const codeLabel = document.createElement('label');
        codeLabel.textContent = 'Enter Room Code';
        const codeInput = document.createElement('input');
        codeInput.type = 'text';
        codeInput.id = 'net-join-code';
        codeInput.className = 'editor-input';
        codeInput.placeholder = 'e.g. A7X9K2MP';
        codeInput.style.textTransform = 'uppercase';
        codeInput.style.fontSize = '1.2rem';
        codeInput.style.textAlign = 'center';
        codeInput.style.letterSpacing = '4px';
        codeInput.maxLength = 12;
        codeGroup.append(codeLabel, codeInput);

        const confirmJoinBtn = document.createElement('button');
        confirmJoinBtn.id = 'btn-confirm-join';
        confirmJoinBtn.className = 'editor-btn primary-glow';
        confirmJoinBtn.style.width = '100%';
        confirmJoinBtn.style.marginTop = '10px';
        confirmJoinBtn.style.padding = '10px';
        confirmJoinBtn.style.justifyContent = 'center';
        confirmJoinBtn.textContent = 'Connect to Room';

        joinSection.append(codeGroup, confirmJoinBtn);
        body.append(nameGroup, actionsRow, joinSection);
        box.append(header, body);
        this.container.replaceChildren(box);

        closeBtn.addEventListener('click', () => {
            this.close();
            this.callbacks.onExitToMenu();
        });

        nameInput.addEventListener('input', () => {
            this.localSlot.name = nameInput.value || 'Player';
            localStorage.setItem('rts_player_name', this.localSlot.name);
        });

        hostBtn.addEventListener('click', async () => {
            this.isHost = true;
            this.localSlot.isHost = true;
            this.localSlot.color = '#3b82f6';
            this.localSlot.isReady = true;

            try {
                this.initDefaultLobbyState();
                this.renderConnecting('Creating host room...');
                this.roomCode = await this.peerConn.hostRoom();
                this.currentLobbyState.roomCode = this.roomCode;
                this.renderLobbyRoom();
            } catch (err: any) {
                this.showNotice(`Failed to host room: ${err.message}`, true);
                this.renderLobbySelect();
            }
        });

        joinViewBtn.addEventListener('click', () => {
            joinSection.classList.remove('hidden');
        });

        confirmJoinBtn.addEventListener('click', async () => {
            const code = codeInput.value.trim();
            if (!code) {
                this.showNotice('Please enter a room code.', true);
                return;
            }
            this.isHost = false;
            this.localSlot.isHost = false;
            this.localSlot.color = '#ef4444';
            this.localSlot.isReady = false;
            this.roomCode = code.toUpperCase();

            try {
                this.renderConnecting(`Connecting to room ${this.roomCode}...`);
                await this.peerConn.joinRoom(this.roomCode);
            } catch (err: any) {
                this.showNotice(`Failed to join room: ${err.message}`, true);
                this.renderLobbySelect();
            }
        });
    }

    private initDefaultLobbyState() {
        const maps = CustomMapStorage.getAllMaps();
        const firstMap = maps[0] || PRESET_MAPS[0];

        this.currentLobbyState = {
            roomCode: this.roomCode,
            mapId: firstMap.id,
            mapName: firstMap.name,
            mapSize: { cols: firstMap.cols, rows: firstMap.rows },
            isCustomMap: true,
            customMapData: firstMap,
            playerStartGold: 200,
            playerStartWood: 200,
            fowEnabled: true,
            gameSpeed: 1,
            slots: [this.localSlot],
            allReady: false
        };
    }

    private renderConnecting(statusText: string) {
        const box = document.createElement('div');
        box.className = 'editor-modal-box';
        box.style.width = '400px';
        box.style.textAlign = 'center';
        box.style.padding = '30px';

        const icon = document.createElement('div');
        icon.textContent = '📡';
        icon.style.fontSize = '2.5rem';
        icon.style.animation = 'pulse 1s infinite alternate';
        icon.style.display = 'inline-block';

        const heading = document.createElement('h3');
        heading.textContent = statusText;
        heading.style.color = '#fbbf24';
        heading.style.margin = '15px 0 6px 0';

        const sub = document.createElement('p');
        sub.textContent = 'Establishing WebRTC P2P DataChannel...';
        sub.style.color = '#94a3b8';
        sub.style.fontSize = '0.85rem';

        const cancelBtn = document.createElement('button');
        cancelBtn.id = 'btn-cancel-conn';
        cancelBtn.className = 'editor-btn danger';
        cancelBtn.style.margin = '20px auto 0 auto';
        cancelBtn.textContent = 'Cancel';
        cancelBtn.addEventListener('click', () => {
            this.peerConn.disconnect();
            this.renderLobbySelect();
        });

        box.append(icon, heading, sub, cancelBtn);
        this.container.replaceChildren(box);
    }

    private renderLobbyRoom() {
        const storedMaps = CustomMapStorage.getAllMaps();
        if (!this.currentLobbyState) this.initDefaultLobbyState();
        const state = this.currentLobbyState;
        // A host map received over the wire is not in guest storage (by
        // design); list it for display so the selector shows the real map.
        const maps = state.customMapData && !storedMaps.some(m => m.id === state.customMapData!.id)
            ? [state.customMapData, ...storedMaps]
            : storedMaps;

        const box = document.createElement('div');
        box.className = 'editor-modal-box wide';
        box.style.width = '820px';
        box.style.maxHeight = '90vh';

        // Header
        const header = document.createElement('div');
        header.className = 'editor-modal-header';

        const headerLeft = document.createElement('div');
        headerLeft.style.display = 'flex';
        headerLeft.style.alignItems = 'center';
        headerLeft.style.gap = '10px';

        const title = document.createElement('h3');
        title.textContent = '⚔️ Match Lobby';

        const codeBadge = document.createElement('span');
        codeBadge.className = 'editor-badge';
        codeBadge.style.fontSize = '0.9rem';
        codeBadge.style.letterSpacing = '2px';

        const codeVal = document.createElement('strong');
        codeVal.id = 'lobby-room-code-val';
        codeVal.style.color = '#fff';
        codeVal.style.cursor = 'pointer';
        codeVal.style.textDecoration = 'underline';
        codeVal.title = 'Click to copy';
        codeVal.textContent = this.roomCode;
        codeBadge.append(document.createTextNode('ROOM CODE: '), codeVal);
        headerLeft.append(title, codeBadge);

        const leaveBtn = document.createElement('button');
        leaveBtn.className = 'modal-close-btn';
        leaveBtn.id = 'btn-leave-lobby';
        leaveBtn.textContent = '×';

        header.append(headerLeft, leaveBtn);

        // Body
        const body = document.createElement('div');
        body.className = 'editor-modal-body modal-scroll';
        body.style.padding = '16px';

        const mainRow = document.createElement('div');
        mainRow.className = 'form-row';
        mainRow.style.gap = '16px';

        // Left column: Players & Map Settings
        const leftCol = document.createElement('div');
        leftCol.style.flex = '1.2';
        leftCol.style.display = 'flex';
        leftCol.style.flexDirection = 'column';
        leftCol.style.gap = '14px';

        const playersHeading = document.createElement('h4');
        playersHeading.className = 'settings-subheading';
        playersHeading.textContent = 'Players (1v1)';

        const slotsContainer = document.createElement('div');
        slotsContainer.className = 'lobby-slots-container';

        const hostReady = this.isHost ? this.localSlot.isReady : Boolean(this.remoteSlot?.isReady);
        const hostCard = this.createPlayerSlotCard({
            cardClass: 'host-slot',
            badgeClass: 'blue',
            badgeLabel: 'Player 1 (Host)',
            isReady: hostReady,
            readyLabel: hostReady ? '✅ READY' : '⏳ NOT READY',
            playerName: this.isHost ? this.localSlot.name : (this.remoteSlot?.name || 'Connecting...'),
            faction: this.isHost ? this.localSlot.faction : (this.remoteSlot?.faction || 'Humans'),
            heroName: this.isHost ? this.localSlot.heroName : (this.remoteSlot?.heroName || 'Paladin'),
        });

        const guestReady = !this.isHost ? this.localSlot.isReady : Boolean(this.remoteSlot?.isReady);
        const guestReadyLabel = !this.isHost
            ? (this.localSlot.isReady ? '✅ READY' : '⏳ NOT READY')
            : (this.remoteSlot ? (this.remoteSlot.isReady ? '✅ READY' : '⏳ NOT READY') : 'WAITING FOR PLAYER...');
        const guestCard = this.createPlayerSlotCard({
            cardClass: 'guest-slot',
            badgeClass: 'red',
            badgeLabel: 'Player 2 (Challenger)',
            isReady: guestReady,
            readyLabel: guestReadyLabel,
            playerName: !this.isHost ? this.localSlot.name : (this.remoteSlot?.name || 'Empty Slot'),
            faction: !this.isHost ? this.localSlot.faction : (this.remoteSlot?.faction || 'Orcs'),
            heroName: !this.isHost ? this.localSlot.heroName : (this.remoteSlot?.heroName || 'Stormseer'),
        });

        slotsContainer.append(hostCard, guestCard);

        // Local Player Loadout
        const loadoutHeading = document.createElement('h4');
        loadoutHeading.className = 'settings-subheading';
        loadoutHeading.textContent = 'Your Loadout';

        const loadoutRow = document.createElement('div');
        loadoutRow.className = 'form-row';

        const facGroup = document.createElement('div');
        facGroup.className = 'form-group half';
        const facLabel = document.createElement('label');
        facLabel.textContent = 'Your Faction';
        const facSelect = document.createElement('select');
        facSelect.id = 'lobby-sel-faction';
        facSelect.className = 'editor-select';
        for (const opt of FACTION_OPTIONS) {
            const el = document.createElement('option');
            el.value = opt.value;
            el.textContent = opt.label;
            el.selected = this.localSlot.faction === opt.value;
            facSelect.appendChild(el);
        }
        facGroup.append(facLabel, facSelect);

        const heroGroup = document.createElement('div');
        heroGroup.className = 'form-group half';
        const heroLabel = document.createElement('label');
        heroLabel.textContent = 'Starting Hero';
        const heroSelect = document.createElement('select');
        heroSelect.id = 'lobby-sel-hero';
        heroSelect.className = 'editor-select';
        heroGroup.append(heroLabel, heroSelect);

        loadoutRow.append(facGroup, heroGroup);

        // Battlefield Map
        const mapHeading = document.createElement('h4');
        mapHeading.className = 'settings-subheading';
        mapHeading.textContent = 'Battlefield Map';

        const mapRow = document.createElement('div');
        mapRow.className = 'form-row';

        const mapGroup = document.createElement('div');
        mapGroup.className = 'form-group half';
        const mapLabel = document.createElement('label');
        mapLabel.textContent = 'Selected Map';
        const mapSelect = document.createElement('select');
        mapSelect.id = 'lobby-sel-map';
        mapSelect.className = 'editor-select';
        mapSelect.disabled = !this.isHost;
        for (const m of maps) {
            const el = document.createElement('option');
            el.value = m.id;
            el.textContent = `${m.name} (${m.cols}x${m.rows})`;
            el.selected = state.mapId === m.id;
            mapSelect.appendChild(el);
        }
        mapGroup.append(mapLabel, mapSelect);

        const fowGroup = document.createElement('div');
        fowGroup.className = 'form-group half';
        const fowLabel = document.createElement('label');
        fowLabel.textContent = 'Fog of War';
        const fowSelect = document.createElement('select');
        fowSelect.id = 'lobby-sel-fow';
        fowSelect.className = 'editor-select';
        fowSelect.disabled = !this.isHost;
        const fowOn = document.createElement('option');
        fowOn.value = 'true';
        fowOn.textContent = 'Enabled (Standard Exploration)';
        fowOn.selected = state.fowEnabled;
        const fowOff = document.createElement('option');
        fowOff.value = 'false';
        fowOff.textContent = 'Disabled (Full Vision)';
        fowOff.selected = !state.fowEnabled;
        fowSelect.append(fowOn, fowOff);
        fowGroup.append(fowLabel, fowSelect);

        mapRow.append(mapGroup, fowGroup);
        leftCol.append(playersHeading, slotsContainer, loadoutHeading, loadoutRow, mapHeading, mapRow);

        // Right column: Lobby Chat
        const rightCol = document.createElement('div');
        rightCol.style.flex = '0.9';
        rightCol.style.display = 'flex';
        rightCol.style.flexDirection = 'column';
        rightCol.style.background = '#1c110d';
        rightCol.style.border = '1.5px solid #5d4037';
        rightCol.style.borderRadius = '6px';
        rightCol.style.padding = '10px';

        const chatHeading = document.createElement('h4');
        chatHeading.style.margin = '0 0 6px 0';
        chatHeading.style.color = '#fbbf24';
        chatHeading.style.fontSize = '0.85rem';
        chatHeading.textContent = 'Lobby Comms';

        const chatLog = document.createElement('div');
        chatLog.id = 'lobby-chat-log';
        chatLog.className = 'lobby-chat-box';
        for (const m of this.chatMessages) {
            chatLog.appendChild(this.createChatMessageRow(m));
        }

        const chatInputRow = document.createElement('div');
        chatInputRow.className = 'form-row';
        chatInputRow.style.marginTop = '8px';

        const chatInput = document.createElement('input');
        chatInput.type = 'text';
        chatInput.id = 'lobby-chat-input';
        chatInput.className = 'editor-input';
        chatInput.style.flex = '1';
        chatInput.placeholder = 'Type chat message...';
        chatInput.maxLength = 100;

        const sendChatBtn = document.createElement('button');
        sendChatBtn.id = 'btn-lobby-send-chat';
        sendChatBtn.className = 'editor-btn';
        sendChatBtn.textContent = 'Send';

        chatInputRow.append(chatInput, sendChatBtn);
        rightCol.append(chatHeading, chatLog, chatInputRow);

        mainRow.append(leftCol, rightCol);
        body.appendChild(mainRow);

        // Footer
        const footer = document.createElement('div');
        footer.className = 'editor-modal-footer';
        footer.style.justifyContent = 'space-between';

        const pingWrap = document.createElement('div');
        pingWrap.style.display = 'flex';
        pingWrap.style.alignItems = 'center';
        pingWrap.style.gap = '10px';
        pingWrap.style.fontSize = '0.85rem';
        pingWrap.style.color = '#94a3b8';

        const pingSpan = document.createElement('span');
        const pingVal = document.createElement('strong');
        pingVal.id = 'lobby-local-ping';
        pingVal.style.color = '#22c55e';
        pingVal.textContent = `${this.localSlot.pingMs}ms`;
        pingSpan.append(document.createTextNode('📶 Ping: '), pingVal);
        pingWrap.appendChild(pingSpan);

        const footerActions = document.createElement('div');
        footerActions.style.display = 'flex';
        footerActions.style.gap = '10px';

        const readyBtn = document.createElement('button');
        readyBtn.id = 'btn-lobby-ready';
        readyBtn.className = `editor-btn ${this.localSlot.isReady ? 'danger' : 'primary-glow'}`;
        readyBtn.textContent = this.localSlot.isReady ? '❌ Cancel Ready' : '✅ Ready Up';
        footerActions.appendChild(readyBtn);

        if (this.isHost) {
            const startBtn = document.createElement('button');
            startBtn.id = 'btn-lobby-start-game';
            startBtn.className = 'editor-btn primary-glow';
            startBtn.disabled = !this.remoteSlot || !this.remoteSlot.isReady || !this.localSlot.isReady;
            startBtn.textContent = '🚀 Launch Match';
            footerActions.appendChild(startBtn);
        }

        footer.append(pingWrap, footerActions);
        box.append(header, body, footer);
        this.container.replaceChildren(box);

        this.updateHeroOptions();
        this.wireLobbyEvents();
    }

    private updateHeroOptions() {
        const selHero = this.container.querySelector('#lobby-sel-hero') as HTMLSelectElement;
        if (!selHero) return;

        const fac = this.localSlot.faction;
        let heroes: { id: number; name: string }[] = [];
        if (fac === 'Humans') {
            heroes = [{ id: 21, name: 'Paladin' }, { id: 28, name: 'Aethermage' }, { id: 15, name: 'High King' }];
        } else if (fac === 'Orcs') {
            heroes = [{ id: 34, name: 'Stormseer' }, { id: 53, name: 'Ironpaw Caskwarden' }];
        } else if (fac === 'Undead') {
            heroes = [{ id: 36, name: 'Grave Knight' }, { id: 37, name: 'Rimecaller' }];
        } else if (fac === 'NightElves') {
            heroes = [{ id: 40, name: 'Forest Avatar' }, { id: 54, name: 'Shadow Ranger' }];
        }

        const optionEls = heroes.map(h => {
            const opt = document.createElement('option');
            opt.value = String(h.id);
            opt.textContent = h.name;
            opt.selected = this.localSlot.heroType === h.id;
            return opt;
        });
        selHero.replaceChildren(...optionEls);

        if (heroes.length > 0 && !heroes.some(h => h.id === this.localSlot.heroType)) {
            this.localSlot.heroType = heroes[0].id;
            this.localSlot.heroName = heroes[0].name;
        }
    }

    private wireLobbyEvents() {
        // Room Code Copy
        this.container.querySelector('#lobby-room-code-val')?.addEventListener('click', () => {
            navigator.clipboard.writeText(this.roomCode);
            this.showNotice(`Copied room code "${this.roomCode}" to clipboard! Share this with your friend.`, false);
        });

        // Leave button
        this.container.querySelector('#btn-leave-lobby')?.addEventListener('click', () => {
            this.close();
            this.callbacks.onExitToMenu();
        });

        // Faction selector
        const facSelect = this.container.querySelector('#lobby-sel-faction') as HTMLSelectElement;
        facSelect?.addEventListener('change', () => {
            this.localSlot.faction = facSelect.value as any;
            this.updateHeroOptions();
            this.notifySlotChange();
            this.renderLobbyRoom();
        });

        // Hero selector
        const heroSelect = this.container.querySelector('#lobby-sel-hero') as HTMLSelectElement;
        heroSelect?.addEventListener('change', () => {
            this.localSlot.heroType = parseInt(heroSelect.value, 10);
            this.localSlot.heroName = heroSelect.options[heroSelect.selectedIndex].text;
            this.notifySlotChange();
        });

        // Map selector (Host only)
        const mapSelect = this.container.querySelector('#lobby-sel-map') as HTMLSelectElement;
        mapSelect?.addEventListener('change', () => {
            const mapId = mapSelect.value;
            const targetMap = CustomMapStorage.getMap(mapId) || PRESET_MAPS[0];
            this.currentLobbyState.mapId = targetMap.id;
            this.currentLobbyState.mapName = targetMap.name;
            this.currentLobbyState.mapSize = { cols: targetMap.cols, rows: targetMap.rows };
            this.currentLobbyState.customMapData = targetMap;

            // Broadcast map change to guest + transfer map payload
            this.broadcastLobbyState();
            this.peerConn.sendPacket({
                type: 'MAP_DATA_TRANSFER',
                payload: targetMap
            });
            this.renderLobbyRoom();
        });

        // FoW selector (Host only)
        const fowSelect = this.container.querySelector('#lobby-sel-fow') as HTMLSelectElement;
        fowSelect?.addEventListener('change', () => {
            this.currentLobbyState.fowEnabled = fowSelect.value === 'true';
            this.broadcastLobbyState();
        });

        // Ready Button
        this.container.querySelector('#btn-lobby-ready')?.addEventListener('click', () => {
            this.localSlot.isReady = !this.localSlot.isReady;
            this.notifySlotChange();
            this.renderLobbyRoom();
        });

        // Start Game Button (Host only)
        this.container.querySelector('#btn-lobby-start-game')?.addEventListener('click', () => {
            if (!this.isHost || !this.remoteSlot || !this.remoteSlot.isReady || !this.localSlot.isReady) return;

            const randomSeed = cryptoRandomInt(1000000) + 1;
            this.peerConn.sendPacket({
                type: 'GAME_START',
                seed: randomSeed,
                lobbyState: this.currentLobbyState
            });

            this.container.classList.add('hidden');
            this.matchInProgress = true;
            this.callbacks.onStartGame(this.currentLobbyState, randomSeed, true);
        });

        // Chat send
        const chatInput = this.container.querySelector('#lobby-chat-input') as HTMLInputElement;
        const sendBtn = this.container.querySelector('#btn-lobby-send-chat');

        const sendChat = () => {
            const msg = chatInput.value.trim();
            if (!msg) return;
            chatInput.value = '';

            const payload: ChatMessagePayload = {
                senderId: this.peerConn.peerId,
                senderName: this.localSlot.name,
                senderColor: this.localSlot.color,
                message: msg,
                channel: 'all',
                timestamp: Date.now()
            };
            this.chatMessages.push(payload);
            this.peerConn.sendPacket({ type: 'CHAT_MESSAGE', payload });
            this.appendChatMessage(payload);
        };

        sendBtn?.addEventListener('click', sendChat);
        chatInput?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') sendChat();
        });
    }

    private notifySlotChange() {
        this.peerConn.sendPacket({
            type: 'SLOT_UPDATE',
            payload: this.localSlot
        });
    }

    private broadcastLobbyState() {
        if (!this.isHost) return;
        this.currentLobbyState.slots = [this.localSlot];
        if (this.remoteSlot) this.currentLobbyState.slots.push(this.remoteSlot);
        this.peerConn.sendPacket({
            type: 'LOBBY_STATE',
            payload: this.currentLobbyState
        });
    }

    private handlePacket(packet: NetworkPacket) {
        if (this.matchInProgress) {
            this.callbacks.onGamePacket?.(packet);
            return;
        }
        if (packet.type === 'LOBBY_STATE') {
            this.currentLobbyState = packet.payload;
            const other = packet.payload.slots.find(s => s.isHost !== this.isHost);
            if (other) this.remoteSlot = other;
            this.renderLobbyRoom();
        } else if (packet.type === 'SLOT_UPDATE') {
            this.remoteSlot = {
                ...(this.remoteSlot || this.localSlot),
                ...packet.payload,
                // Never allow a remote peer to spoof host status
                isHost: !this.isHost,
            };
            if (this.isHost) {
                this.broadcastLobbyState();
            }
            this.renderLobbyRoom();
        } else if (packet.type === 'MAP_DATA_TRANSFER') {
            // Keep the host's map in memory for this lobby/match only. Never
            // persist peer data into the guest's map storage: saveMap() keyed
            // by id let a host overwrite a guest map reusing its id, and
            // repeated transfers could fill localStorage. The match starts
            // from currentLobbyState.customMapData (and GAME_START carries
            // its own copy), so nothing needs the stored copy.
            this.currentLobbyState.customMapData = packet.payload;
            this.currentLobbyState.mapId = packet.payload.id;
            this.currentLobbyState.mapName = packet.payload.name;
            this.currentLobbyState.mapSize = { cols: packet.payload.cols, rows: packet.payload.rows };
            this.renderLobbyRoom();
        } else if (packet.type === 'CHAT_MESSAGE') {
            this.chatMessages.push(packet.payload);
            this.appendChatMessage(packet.payload);
        } else if (packet.type === 'GAME_START') {
            this.container.classList.add('hidden');
            this.matchInProgress = true;
            this.callbacks.onStartGame(packet.lobbyState, packet.seed, false);
        }
    }

    private appendChatMessage(payload: ChatMessagePayload) {
        const log = this.container.querySelector('#lobby-chat-log');
        if (!log) return;
        log.appendChild(this.createChatMessageRow(payload));
        log.scrollTop = log.scrollHeight;
    }
}
