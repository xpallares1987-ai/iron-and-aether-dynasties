export type EventCallback<T = any> = (data: T) => void;

export interface GameEvents {
    // Game Lifecycle
    'game:init': void;
    'game:start': void;
    'game:pause': boolean;
    'game:speed': number;
    'game:over': { losingFaction: number; losingEntityId?: number };

    // Resources & Economy
    'resource:add': { amount: number; type: number; faction: number };
    'resource:updated': { gold: number; wood: number; stone: number; food: number; favor: number };
    'market:transaction': { commodity: string; isBuy: boolean; quantity: number; price: number };

    // Combat & Damage
    'combat:attack': { attackerId: number; targetId: number; damage: number };
    'combat:damage': { targetId: number; amount: number; isCrit: boolean; damageType: number };
    'combat:kill': { killerId: number; victimId: number; victimType: number; victimFaction: number };
    'combat:alert': { x: number; y: number };
    'combat:ability_cast': { heroId: number; ability: string; x?: number; y?: number; targetId?: number };

    // Selection & Input
    'selection:changed': number[];
    'interaction_mode:changed': string;

    // Subsystems
    'celestial:phase_changed': { phase: string; darkness: number; isEclipse: boolean };
    'weather:changed': { weather: string };
    'power:status_changed': { faction: number; status: 'Normal' | 'Brownout' | 'Blackout'; deficit: number };
    'radar:sweep': { faction: number; x: number; y: number; radius: number };
    'castle:popularity_changed': { faction: number; popularity: number };
    'fow:flare_launched': { x: number; y: number; radius: number };
    'fow:ward_deployed': { x: number; y: number; faction: number };

    // UI & Audio Notifications
    'ui:damage_text': { x: number; y: number; text: string | number; color?: number };
    'ui:modal_open': string;
    'ui:modal_close': string;
    'audio:sfx': { name: string; x?: number; y?: number };
    'audio:voice': { alert: string; faction?: number };
}

export class EventBus {
    private static instance: EventBus;
    private listeners: Map<string, Set<EventCallback>> = new Map();

    private constructor() {}

    public static get(): EventBus {
        if (!EventBus.instance) {
            EventBus.instance = new EventBus();
        }
        return EventBus.instance;
    }

    public on<K extends keyof GameEvents>(event: K, callback: EventCallback<GameEvents[K]>): () => void {
        if (!this.listeners.has(event)) {
            this.listeners.set(event, new Set());
        }
        const set = this.listeners.get(event)!;
        set.add(callback as EventCallback);

        return () => {
            set.delete(callback as EventCallback);
            if (set.size === 0) {
                this.listeners.delete(event);
            }
        };
    }

    public once<K extends keyof GameEvents>(event: K, callback: EventCallback<GameEvents[K]>): () => void {
        const unsubscribe = this.on(event, ((data: GameEvents[K]) => {
            unsubscribe();
            callback(data);
        }) as EventCallback);
        return unsubscribe;
    }

    public emit<K extends keyof GameEvents>(event: K, data?: GameEvents[K]): void {
        const set = this.listeners.get(event);
        if (!set || set.size === 0) return;

        for (const listener of Array.from(set)) {
            try {
                listener(data);
            } catch (err) {
                console.error(`[EventBus] Error in listener for event "${event}":`, err);
            }
        }
    }

    public clear(): void {
        this.listeners.clear();
    }
}

export const events = EventBus.get();
