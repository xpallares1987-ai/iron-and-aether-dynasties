import type { Game } from '../../Game';

export class ResourceHUD {
    private resourceCount: HTMLElement | null;
    private woodCount: HTMLElement | null;
    private stoneCount: HTMLElement | null;
    private foodCount: HTMLElement | null;
    private populationCount: HTMLElement | null;
    private favorCount: HTMLElement | null;
    private objectiveDisplay: HTMLElement | null;
    private fallenHeroAlert: HTMLElement | null;
    private fallenHeroText: HTMLElement | null;
    private docBadge: HTMLElement | null;
    private docText: HTMLElement | null;
    private layerToggleText: HTMLElement | null;
    private combatAlertBanner: HTMLElement | null;

    private static readonly DOCTRINE_NAMES: Record<string, string> = {
        'ScarletCrusade': '🔥 Dawnfire Crusade',
        'KirinTor': '⚡ Aetherium Order',
        'IronHorde': '⚙️ Ironclad Foundry',
        'Shadowmoon': '🌑 Eclipse Pact',
        'CultOfTheDamned': '☣️ Plaguebinders',
        'DreadlordCovenant': '🦇 Dreadwraiths',
        'DruidicConclave': '🌿 Druids',
        'ShadowWardens': '🗡️ Wardens'
    };

    constructor() {
        this.resourceCount = document.getElementById('resource-count');
        this.woodCount = document.getElementById('wood-count');
        this.stoneCount = document.getElementById('stone-count');
        this.foodCount = document.getElementById('food-count');
        this.populationCount = document.getElementById('population-count');
        this.favorCount = document.getElementById('favor-count');
        this.objectiveDisplay = document.getElementById('objective-display');
        this.fallenHeroAlert = document.getElementById('fallen-hero-alert');
        this.fallenHeroText = document.getElementById('fallen-hero-text');
        this.docBadge = document.getElementById('doctrine-badge');
        this.docText = document.getElementById('doctrine-badge-text');
        this.layerToggleText = document.getElementById('layer-toggle-text');
        this.combatAlertBanner = document.getElementById('combat-alert-banner');
    }

    public update(game: Game) {
        if (this.resourceCount) this.resourceCount.textContent = Math.floor(game.resources).toString();
        if (this.woodCount) this.woodCount.textContent = Math.floor(game.wood).toString();
        if (this.stoneCount) this.stoneCount.textContent = Math.floor(game.stone).toString();
        if (this.foodCount) this.foodCount.textContent = Math.floor(game.food).toString();
        if (this.populationCount) this.populationCount.textContent = `${game.getPopulation()}/50`;
        if (this.favorCount) this.favorCount.textContent = `${Math.floor(game.favor)}/500`;

        // Doctrine badge
        if (this.docBadge && this.docText) {
            if (game.playerDoctrine) {
                this.docBadge.style.display = 'flex';
                this.docText.textContent = ResourceHUD.DOCTRINE_NAMES[game.playerDoctrine] || game.playerDoctrine;
            } else {
                this.docBadge.style.display = 'none';
            }
        }

        // Objective summary line
        if (this.objectiveDisplay) {
            const scenario = game.currentScenario;
            if (scenario?.id === 'siege_citadel') {
                const objs = scenario.objectives;
                const currentObj = objs.find(o => !(o as any).isCompleted) || objs[objs.length - 1];
                if (currentObj) {
                    this.objectiveDisplay.textContent = currentObj.description || 'Objective: Slay High Rimecaller';
                }
            } else {
                const obj = scenario?.objectives[0];
                if (obj) {
                    if (obj.type === 'DestroyEnemy') this.objectiveDisplay.textContent = 'Objective: Destroy Enemy Base';
                    else if (obj.type === 'Survive') {
                        const rem = Math.max(0, (obj.targetTime || 0) - game.gameTime);
                        const mins = Math.floor(rem / 60);
                        const secs = Math.floor(rem % 60);
                        this.objectiveDisplay.textContent = `Survive: ${mins}:${secs < 10 ? '0' : ''}${secs}`;
                    } else if (obj.type === 'Gather') {
                        const cur = Math.floor(game[obj.targetResource as keyof typeof game] as number);
                        this.objectiveDisplay.textContent = `Gather: ${cur} / ${obj.targetAmount} ${obj.targetResource}`;
                    } else if (obj.type === 'Escort') this.objectiveDisplay.textContent = 'Objective: Protect the King';
                    else if (obj.type === 'SlayBoss') this.objectiveDisplay.textContent = 'Objective: Slay the Boss';
                }
            }
        }

        // Fallen Hero Alert
        if (this.fallenHeroAlert && this.fallenHeroText) {
            const playerFallen = game.heroManager.getFallenHeroes(0);
            if (playerFallen.length > 0) {
                this.fallenHeroAlert.classList.remove('hidden');
                const f = playerFallen[0];
                this.fallenHeroText.textContent = f.isReviving
                    ? `Reviving ${f.heroName.split(' ')[0]} (${Math.round(f.reviveProgress * 100)}%)`
                    : `${f.heroName.split(' ')[0]} Fallen (Altar)`;
            } else {
                this.fallenHeroAlert.classList.add('hidden');
            }
        }

        // Layer Toggle HUD indicator
        if (this.layerToggleText) {
            if (game.currentViewLayer === 1) {
                this.layerToggleText.innerHTML = '🕳️ Underdark';
                this.layerToggleText.style.color = '#c084fc';
            } else {
                this.layerToggleText.innerHTML = '🌍 Surface';
                this.layerToggleText.style.color = '#38bdf8';
            }
        }

        // Combat Alert Banner
        if (this.combatAlertBanner) {
            if (game.alertTimer > 0 && game.activeAlertLocation) {
                this.combatAlertBanner.classList.remove('hidden');
            } else {
                this.combatAlertBanner.classList.add('hidden');
            }
        }
    }
}
