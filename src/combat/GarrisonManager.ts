import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import {
    UnitType, Transform, Garrison, GarrisonedIn, Selected
} from '../ecs/Components';

export class GarrisonManager {
    private game: Game;
    private combatManager: CombatManager;

    constructor(game: Game, combatManager: CombatManager) {
        this.game = game;
        this.combatManager = combatManager;
    }

    public garrisonUnit(unitId: number, hostId: number): boolean {
        const hostType = UnitType[hostId];
        let maxCap: number;
        if (hostType === 4) maxCap = 2; // Watch tower
        else if (hostType === 45) maxCap = 4; // Guard tower
        else if (hostType === 10 || hostType === 5) maxCap = 8; // Castle / Keep
        else if (hostType === 49) maxCap = 8; // Transport Ship
        else if (hostType === 50) maxCap = 6; // Air Transport
        else return false;

        let list = Garrison.get(hostId);
        if (!list) {
            list = [];
            Garrison.set(hostId, list);
        }
        if (list.length >= maxCap) {
            this.game.renderManager.spawnDamageText(Transform.x[hostId], Transform.y[hostId] - 20, 'Full!', false, 0xef4444);
            return false;
        }

        list.push(unitId);
        GarrisonedIn[unitId] = hostId;
        Selected[unitId] = 0;
        this.game.audio.playSpatial('mine', Transform.x[hostId], Transform.y[hostId], 0, 0);
        this.combatManager.spawnParticle(Transform.x[unitId], Transform.y[unitId], 0x38bdf8, 3, 0.4, 0, -20);
        return true;
    }

    public ungarrisonAll(hostId: number): void {
        const list = Garrison.get(hostId);
        if (!list || list.length === 0) return;

        const hx = Transform.x[hostId];
        const hy = Transform.y[hostId];
        for (let i = 0; i < list.length; i++) {
            const u = list[i];
            GarrisonedIn[u] = -1;
            const angle = (i / list.length) * Math.PI * 2;
            Transform.x[u] = hx + Math.cos(angle) * 35;
            Transform.y[u] = hy + Math.sin(angle) * 35;
            Transform.prevX[u] = Transform.x[u];
            Transform.prevY[u] = Transform.y[u];
            this.combatManager.spawnParticle(Transform.x[u], Transform.y[u], 0x4ade80, 3, 0.4, 0, -20);
        }
        Garrison.delete(hostId);
        this.game.renderManager.spawnDamageText(hx, hy - 25, 'Unloaded!', false, 0x4ade80);
        this.game.audio.playSpatial('deposit', hx, hy, 0, 0);
    }
}
