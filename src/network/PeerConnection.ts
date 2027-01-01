import { Peer } from 'peerjs';
import type { DataConnection } from 'peerjs';
import type { NetworkPacket } from './NetworkTypes';
import { isHostOnlyPacket, parseNetworkPacket } from './PacketGuard';
import { PacketRateLimiter, estimatePacketBytes } from './RateLimiter';

import { generateRoomCode, sanitizeRoomCode, toPeerId } from './roomCode';

export { PEER_ID_PREFIX, sanitizeRoomCode, toPeerId } from './roomCode';

export interface PeerConnectionCallbacks {
    onConnected?: (peerId: string, isHost: boolean) => void;
    onDisconnected?: (reason?: string) => void;
    onPacket?: (packet: NetworkPacket) => void;
    onError?: (errorMsg: string) => void;
    onPingUpdated?: (pingMs: number) => void;
}

export class PeerConnection {
    public peer: Peer | null = null;
    public connection: DataConnection | null = null;
    public peerId: string = '';
    public remotePeerId: string = '';
    public isHost: boolean = false;
    public isConnected: boolean = false;
    public currentPingMs: number = 0;

    private pingIntervalId: number = 0;
    private callbacks: PeerConnectionCallbacks;
    private rateLimiter = new PacketRateLimiter();
    private lastRateLimitWarnMs: number = 0;

    constructor(callbacks: PeerConnectionCallbacks = {}) {
        this.callbacks = callbacks;
    }

    private static readonly MAX_HOST_RETRIES = 5;

    /**
     * Host a new multiplayer room with a clean, short room ID prefix.
     */
    public hostRoom(customRoomCode?: string, attempt: number = 0): Promise<string> {
        return new Promise((resolve, reject) => {
            this.disconnect();
            this.isHost = true;

            const code = (customRoomCode && sanitizeRoomCode(customRoomCode)) || generateRoomCode();
            const fullPeerId = toPeerId(code);

            try {
                this.peer = new Peer(fullPeerId, {
                    debug: 1,
                    config: {
                        iceServers: [
                            { urls: 'stun:stun.l.google.com:19302' },
                            { urls: 'stun:global.stun.twilio.com:3478' }
                        ]
                    }
                });

                this.peer.on('open', (_id) => {
                    this.peerId = code.toUpperCase();
                    this.setupHostListeners();
                    resolve(this.peerId);
                });

                this.peer.on('error', (err: any) => {
                    console.error('[PeerConnection] Host error:', err);
                    if (err.type === 'unavailable-id') {
                        if (attempt >= PeerConnection.MAX_HOST_RETRIES) {
                            const retryErr = new Error('Unable to allocate an available room code after multiple attempts.');
                            if (this.callbacks.onError) this.callbacks.onError(retryErr.message);
                            reject(retryErr);
                            return;
                        }
                        // Retry with unique code
                        this.hostRoom(undefined, attempt + 1).then(resolve).catch(reject);
                        return;
                    }
                    if (this.callbacks.onError) this.callbacks.onError(err.message || 'Host connection error');
                    reject(err);
                });
            } catch (e: any) {
                reject(e);
            }
        });
    }

    /**
     * Join an existing multiplayer room using its room code.
     */
    public joinRoom(roomCode: string): Promise<void> {
        return new Promise((resolve, reject) => {
            this.disconnect();
            this.isHost = false;

            const targetHostPeerId = toPeerId(roomCode);

            try {
                // Initialize client peer with random client ID
                this.peer = new Peer({
                    debug: 1,
                    config: {
                        iceServers: [
                            { urls: 'stun:stun.l.google.com:19302' },
                            { urls: 'stun:global.stun.twilio.com:3478' }
                        ]
                    }
                });

                this.peer.on('open', () => {
                    const conn = this.peer!.connect(targetHostPeerId, {
                        reliable: true
                    });
                    this.setupConnection(conn, () => {
                        this.remotePeerId = roomCode.toUpperCase();
                        resolve();
                    });
                });

                this.peer.on('error', (err: any) => {
                    console.error('[PeerConnection] Guest error:', err);
                    const msg = err.type === 'peer-unavailable' 
                        ? `Room "${roomCode}" was not found or the host disconnected.`
                        : (err.message || 'Failed to connect to host');
                    if (this.callbacks.onError) this.callbacks.onError(msg);
                    reject(new Error(msg));
                });
            } catch (e: any) {
                reject(e);
            }
        });
    }

    private setupHostListeners() {
        if (!this.peer) return;

        this.peer.on('connection', (conn) => {
            // One guest per room: a second inbound connection (guessed code,
            // port scan of the broker namespace, duplicate tab) must not
            // replace the established peer.
            if (this.connection) {
                console.warn('[PeerConnection] Rejecting extra inbound connection from:', conn.peer);
                try { conn.close(); } catch (_) {}
                return;
            }
            console.log('[PeerConnection] Guest connected to host room:', conn.peer);
            this.setupConnection(conn, () => {
                this.remotePeerId = conn.peer;
            });
        });
    }

    private setupConnection(conn: DataConnection, onOpenCallback?: () => void) {
        this.connection = conn;

        conn.on('open', () => {
            console.log('[PeerConnection] DataChannel opened with peer:', conn.peer);
            this.isConnected = true;
            this.startPingLoop();
            if (onOpenCallback) onOpenCallback();
            if (this.callbacks.onConnected) this.callbacks.onConnected(conn.peer, this.isHost);
        });

        conn.on('data', (data: unknown) => {
            // Quota check before parsing: PacketGuard admits legitimately
            // large payloads, so shape validation alone cannot stop a peer
            // flooding the tab with maximum-size packets.
            const rawType = (data as { type?: unknown } | null)?.type;
            if (!this.rateLimiter.tryAcquire(typeof rawType === 'string' ? rawType : '', estimatePacketBytes(data))) {
                const nowMs = Date.now();
                if (nowMs - this.lastRateLimitWarnMs >= 1000) {
                    this.lastRateLimitWarnMs = nowMs;
                    console.warn('[PeerConnection] Dropped packet over rate limit:', rawType);
                }
                return;
            }
            try {
                const packet = parseNetworkPacket(data);
                if (!packet) {
                    console.warn('[PeerConnection] Dropped malformed or unknown packet from peer.');
                    return;
                }
                if (this.isHost && isHostOnlyPacket(packet.type)) {
                    console.warn('[PeerConnection] Dropped host-only packet received from guest:', packet.type);
                    return;
                }
                this.handleInternalPacket(packet);
                if (this.callbacks.onPacket) {
                    this.callbacks.onPacket(packet);
                }
            } catch (err) {
                console.error('[PeerConnection] Failed to parse incoming packet:', err);
            }
        });

        conn.on('close', () => {
            console.warn('[PeerConnection] Connection closed.');
            if (this.connection === conn) this.connection = null;
            this.handleDisconnection('Connection closed by remote peer');
        });

        conn.on('error', (err) => {
            console.error('[PeerConnection] Connection error:', err);
            if (this.connection === conn) this.connection = null;
            this.handleDisconnection(err.message || 'Connection error');
        });
    }

    private handleInternalPacket(packet: NetworkPacket) {
        if (packet.type === 'PING') {
            this.sendPacket({ type: 'PONG', origTimestamp: packet.timestamp, ping: this.currentPingMs });
        } else if (packet.type === 'PONG') {
            const rtt = Date.now() - packet.origTimestamp;
            this.currentPingMs = Math.max(1, Math.round(rtt / 2));
            if (this.callbacks.onPingUpdated) {
                this.callbacks.onPingUpdated(this.currentPingMs);
            }
        }
    }

    public sendPacket(packet: NetworkPacket): boolean {
        if (!this.connection || !this.isConnected) {
            return false;
        }
        try {
            this.connection.send(packet);
            return true;
        } catch (err) {
            console.error('[PeerConnection] Error sending packet:', err);
            return false;
        }
    }

    private startPingLoop() {
        this.stopPingLoop();
        this.pingIntervalId = window.setInterval(() => {
            if (this.isConnected) {
                this.sendPacket({ type: 'PING', timestamp: Date.now() });
            }
        }, 2000);
    }

    private stopPingLoop() {
        if (this.pingIntervalId) {
            clearInterval(this.pingIntervalId);
            this.pingIntervalId = 0;
        }
    }

    private handleDisconnection(reason: string) {
        this.isConnected = false;
        this.stopPingLoop();
        if (this.callbacks.onDisconnected) {
            this.callbacks.onDisconnected(reason);
        }
    }

    public disconnect() {
        this.stopPingLoop();
        this.isConnected = false;
        this.rateLimiter.reset();
        if (this.connection) {
            try { this.connection.close(); } catch (_) {}
            this.connection = null;
        }
        if (this.peer) {
            try { this.peer.destroy(); } catch (_) {}
            this.peer = null;
        }
    }

}
