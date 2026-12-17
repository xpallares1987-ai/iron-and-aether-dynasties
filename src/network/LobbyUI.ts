import { PeerConnection } from './PeerConnection';
import type { PlayerSlot, LobbyStatePayload, ChatMessagePayload, NetworkPacket } from './NetworkTypes';
import { CustomMapStorage } from '../editor/CustomMapStorage';
import { PRESET_MAPS } from '../editor/PresetMaps';
import { escapeHtml, safeColor } from './sanitize';

/** Crypto-backed random int in [0, maxExclusive) for ids and match seeds. */
function cryptoRandomInt(maxExclusive: number): number {
    const bytes = new Uint32Array(1);
    crypto.getRandomValues(bytes);
    return bytes[0] % maxExclusive;
}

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

        this.localSlot = {
            id: 'p_' + cryptoRandomInt(36 ** 4).toString(36).padStart(4, '0'),
            name: localStorage.getItem('rts_player_name') || 'Commander_' + (cryptoRandomInt(900) + 100),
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

    private setupPeerCallbacks() {
        this.peerConn = new PeerConnection({
            onConnected: (_peerId, isHost) => {
                console.log('[LobbyUI] Connected as:', isHost ? 'HOST' : 'GUEST');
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
                alert(`Multiplayer Disconnected: ${reason || 'Connection lost'}`);
                this.remoteSlot = null;
                this.renderLobbyRoom();
            },
            onPacket: (packet) => {
                this.handlePacket(packet);
            },
            onError: (err) => {
                alert(`Network Error: ${err}`);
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

    private renderLobbySelect() {
        this.container.innerHTML = `
            <div class="editor-modal-box" style="width: 500px;">
                <div class="editor-modal-header">
                    <h3>⚔️ Iron & Aether Multiplayer Lobby</h3>
                    <button class="modal-close-btn" id="btn-close-lobby">&times;</button>
                </div>
                <div class="editor-modal-body" style="gap: 18px; padding: 25px;">
                    <div class="form-group">
                        <label>Commander Name</label>
                        <input type="text" id="net-player-name" class="editor-input" value="${escapeHtml(this.localSlot.name)}" maxlength="20" />
                    </div>

                    <div style="display: flex; gap: 12px; margin-top: 10px;">
                        <button id="btn-action-host" class="editor-btn primary-glow" style="flex: 1; padding: 14px; font-size: 1rem; justify-content: center;">
                            🏰 Create Room
                        </button>
                        <button id="btn-action-join-view" class="editor-btn" style="flex: 1; padding: 14px; font-size: 1rem; justify-content: center;">
                            🚪 Join Room
                        </button>
                    </div>

                    <div id="join-room-section" class="hidden" style="border-top: 1px solid rgba(255,255,255,0.1); padding-top: 15px; margin-top: 5px;">
                        <div class="form-group">
                            <label>Enter Room Code</label>
                            <input type="text" id="net-join-code" class="editor-input" placeholder="e.g. A7X9K2MP" style="text-transform: uppercase; font-size: 1.2rem; text-align: center; letter-spacing: 4px;" maxlength="12" />
                        </div>
                        <button id="btn-confirm-join" class="editor-btn primary-glow" style="width: 100%; margin-top: 10px; padding: 10px; justify-content: center;">
                            Connect to Room
                        </button>
                    </div>
                </div>
            </div>
        `;

        this.container.querySelector('#btn-close-lobby')?.addEventListener('click', () => {
            this.close();
            this.callbacks.onExitToMenu();
        });

        const nameInput = this.container.querySelector('#net-player-name') as HTMLInputElement;
        nameInput?.addEventListener('input', () => {
            this.localSlot.name = nameInput.value || 'Player';
            localStorage.setItem('rts_player_name', this.localSlot.name);
        });

        this.container.querySelector('#btn-action-host')?.addEventListener('click', async () => {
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
                alert(`Failed to host room: ${err.message}`);
                this.renderLobbySelect();
            }
        });

        this.container.querySelector('#btn-action-join-view')?.addEventListener('click', () => {
            this.container.querySelector('#join-room-section')?.classList.remove('hidden');
        });

        this.container.querySelector('#btn-confirm-join')?.addEventListener('click', async () => {
            const code = (this.container.querySelector('#net-join-code') as HTMLInputElement).value.trim();
            if (!code) {
                alert('Please enter a room code.');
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
                alert(`Failed to join room: ${err.message}`);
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
        this.container.innerHTML = `
            <div class="editor-modal-box" style="width: 400px; text-align: center; padding: 30px;">
                <div style="font-size: 2.5rem; animation: pulse 1s infinite alternate; display: inline-block;">📡</div>
                <h3 style="color: #fbbf24; margin: 15px 0 6px 0;">${escapeHtml(statusText)}</h3>
                <p style="color: #94a3b8; font-size: 0.85rem;">Establishing WebRTC P2P DataChannel...</p>
                <button id="btn-cancel-conn" class="editor-btn danger" style="margin: 20px auto 0 auto;">Cancel</button>
            </div>
        `;
        this.container.querySelector('#btn-cancel-conn')?.addEventListener('click', () => {
            this.peerConn.disconnect();
            this.renderLobbySelect();
        });
    }

    private renderLobbyRoom() {
        const storedMaps = CustomMapStorage.getAllMaps();
        const state = this.currentLobbyState || this.initDefaultLobbyState();
        // A host map received over the wire is not in guest storage (by
        // design); list it for display so the selector shows the real map.
        const maps = state.customMapData && !storedMaps.some(m => m.id === state.customMapData!.id)
            ? [state.customMapData, ...storedMaps]
            : storedMaps;

        this.container.innerHTML = `
            <div class="editor-modal-box wide" style="width: 820px; max-height: 90vh;">
                <div class="editor-modal-header">
                    <div style="display: flex; align-items: center; gap: 10px;">
                        <h3>⚔️ Match Lobby</h3>
                        <span class="editor-badge" style="font-size: 0.9rem; letter-spacing: 2px;">ROOM CODE: <strong id="lobby-room-code-val" style="color: #fff; cursor: pointer; text-decoration: underline;" title="Click to copy">${escapeHtml(this.roomCode)}</strong></span>
                    </div>
                    <button class="modal-close-btn" id="btn-leave-lobby">&times;</button>
                </div>
                <div class="editor-modal-body modal-scroll" style="padding: 16px;">
                    <div class="form-row" style="gap: 16px;">
                        <!-- Left: Players & Map Settings -->
                        <div style="flex: 1.2; display: flex; flex-direction: column; gap: 14px;">
                            <!-- Player Slots -->
                            <h4 class="settings-subheading">Players (1v1)</h4>
                            <div class="lobby-slots-container">
                                <!-- Slot 1 (Host - Blue) -->
                                <div class="lobby-slot-card host-slot">
                                    <div class="slot-header">
                                        <span class="slot-badge blue">Player 1 (Host)</span>
                                        <span class="slot-ready-tag ${this.isHost ? (this.localSlot.isReady ? 'ready' : '') : (this.remoteSlot?.isReady ? 'ready' : '')}">
                                            ${this.isHost ? (this.localSlot.isReady ? '✅ READY' : '⏳ NOT READY') : (this.remoteSlot?.isReady ? '✅ READY' : '⏳ NOT READY')}
                                        </span>
                                    </div>
                                    <div class="slot-body">
                                        <strong>${escapeHtml(this.isHost ? this.localSlot.name : (this.remoteSlot?.name || 'Connecting...'))}</strong>
                                        <div class="slot-faction-info">
                                            <span>Faction: <strong>${escapeHtml(this.isHost ? this.localSlot.faction : (this.remoteSlot?.faction || 'Humans'))}</strong></span>
                                            <span>Hero: <strong>${escapeHtml(this.isHost ? this.localSlot.heroName : (this.remoteSlot?.heroName || 'Paladin'))}</strong></span>
                                        </div>
                                    </div>
                                </div>

                                <!-- Slot 2 (Guest - Red) -->
                                <div class="lobby-slot-card guest-slot">
                                    <div class="slot-header">
                                        <span class="slot-badge red">Player 2 (Challenger)</span>
                                        <span class="slot-ready-tag ${!this.isHost ? (this.localSlot.isReady ? 'ready' : '') : (this.remoteSlot?.isReady ? 'ready' : '')}">
                                            ${!this.isHost ? (this.localSlot.isReady ? '✅ READY' : '⏳ NOT READY') : (this.remoteSlot ? (this.remoteSlot.isReady ? '✅ READY' : '⏳ NOT READY') : 'WAITING FOR PLAYER...')}
                                        </span>
                                    </div>
                                    <div class="slot-body">
                                        <strong>${escapeHtml(!this.isHost ? this.localSlot.name : (this.remoteSlot?.name || 'Empty Slot'))}</strong>
                                        <div class="slot-faction-info">
                                            <span>Faction: <strong>${escapeHtml(!this.isHost ? this.localSlot.faction : (this.remoteSlot?.faction || 'Orcs'))}</strong></span>
                                            <span>Hero: <strong>${escapeHtml(!this.isHost ? this.localSlot.heroName : (this.remoteSlot?.heroName || 'Stormseer'))}</strong></span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <!-- Local Player Setup Controls -->
                            <h4 class="settings-subheading">Your Loadout</h4>
                            <div class="form-row">
                                <div class="form-group half">
                                    <label>Your Faction</label>
                                    <select id="lobby-sel-faction" class="editor-select">
                                        <option value="Humans" ${this.localSlot.faction === 'Humans' ? 'selected' : ''}>Iron Concord (Humans)</option>
                                        <option value="Orcs" ${this.localSlot.faction === 'Orcs' ? 'selected' : ''}>Ashen Clans (Orcs)</option>
                                        <option value="Undead" ${this.localSlot.faction === 'Undead' ? 'selected' : ''}>Pale Dominion (Undead)</option>
                                        <option value="NightElves" ${this.localSlot.faction === 'NightElves' ? 'selected' : ''}>Verdant Wardens</option>
                                    </select>
                                </div>
                                <div class="form-group half">
                                    <label>Starting Hero</label>
                                    <select id="lobby-sel-hero" class="editor-select">
                                        <!-- Populated dynamically -->
                                    </select>
                                </div>
                            </div>

                            <!-- Map & Match Rules (Host Only) -->
                            <h4 class="settings-subheading">Battlefield Map</h4>
                            <div class="form-row">
                                <div class="form-group half">
                                    <label>Selected Map</label>
                                    <select id="lobby-sel-map" class="editor-select" ${!this.isHost ? 'disabled' : ''}>
                                        ${maps.map(m => `
                                            <option value="${escapeHtml(m.id)}" ${state.mapId === m.id ? 'selected' : ''}>${escapeHtml(m.name)} (${m.cols}x${m.rows})</option>
                                        `).join('')}
                                    </select>
                                </div>
                                <div class="form-group half">
                                    <label>Fog of War</label>
                                    <select id="lobby-sel-fow" class="editor-select" ${!this.isHost ? 'disabled' : ''}>
                                        <option value="true" ${state.fowEnabled ? 'selected' : ''}>Enabled (Standard Exploration)</option>
                                        <option value="false" ${!state.fowEnabled ? 'selected' : ''}>Disabled (Full Vision)</option>
                                    </select>
                                </div>
                            </div>
                        </div>

                        <!-- Right: Lobby Chat & Ping -->
                        <div style="flex: 0.9; display: flex; flex-direction: column; background: #1c110d; border: 1.5px solid #5d4037; border-radius: 6px; padding: 10px;">
                            <h4 style="margin: 0 0 6px 0; color: #fbbf24; font-size: 0.85rem;">Lobby Comms</h4>
                            <div id="lobby-chat-log" class="lobby-chat-box">
                                ${this.chatMessages.map(m => `
                                    <div class="chat-message-row">
                                        <strong style="color:${safeColor(m.senderColor)};">${escapeHtml(m.senderName)}:</strong>
                                        <span>${escapeHtml(m.message)}</span>
                                    </div>
                                `).join('')}
                            </div>
                            <div class="form-row" style="margin-top: 8px;">
                                <input type="text" id="lobby-chat-input" class="editor-input" style="flex: 1;" placeholder="Type chat message..." maxlength="100" />
                                <button id="btn-lobby-send-chat" class="editor-btn">Send</button>
                            </div>
                        </div>
                    </div>
                </div>
                <div class="editor-modal-footer" style="justify-content: space-between;">
                    <div style="display: flex; align-items: center; gap: 10px; font-size: 0.85rem; color: #94a3b8;">
                        <span>📶 Ping: <strong id="lobby-local-ping" style="color: #22c55e;">${this.localSlot.pingMs}ms</strong></span>
                    </div>
                    <div style="display: flex; gap: 10px;">
                        <button id="btn-lobby-ready" class="editor-btn ${this.localSlot.isReady ? 'danger' : 'primary-glow'}">
                            ${this.localSlot.isReady ? '❌ Cancel Ready' : '✅ Ready Up'}
                        </button>
                        ${this.isHost ? `
                            <button id="btn-lobby-start-game" class="editor-btn primary-glow" ${!this.remoteSlot || !this.remoteSlot.isReady || !this.localSlot.isReady ? 'disabled' : ''}>
                                🚀 Launch Match
                            </button>
                        ` : ''}
                    </div>
                </div>
            </div>
        `;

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

        selHero.innerHTML = heroes.map(h => `
            <option value="${h.id}" ${this.localSlot.heroType === h.id ? 'selected' : ''}>${h.name}</option>
        `).join('');

        if (!heroes.some(h => h.id === this.localSlot.heroType)) {
            this.localSlot.heroType = heroes[0].id;
            this.localSlot.heroName = heroes[0].name;
        }
    }

    private wireLobbyEvents() {
        // Room Code Copy
        this.container.querySelector('#lobby-room-code-val')?.addEventListener('click', () => {
            navigator.clipboard.writeText(this.roomCode);
            alert(`Copied room code "${this.roomCode}" to clipboard! Share this with your friend.`);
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
                ...packet.payload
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
        const row = document.createElement('div');
        row.className = 'chat-message-row';
        row.innerHTML = `
            <strong style="color: ${safeColor(payload.senderColor)};">${escapeHtml(payload.senderName)}:</strong>
            <span>${escapeHtml(payload.message)}</span>
        `;
        log.appendChild(row);
        log.scrollTop = log.scrollHeight;
    }
}
