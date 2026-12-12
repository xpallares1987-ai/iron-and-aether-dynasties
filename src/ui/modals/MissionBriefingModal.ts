import { Scenarios, type ScenarioConfig } from '../../config/Scenarios';
import { CustomMapStorage } from '../../editor/CustomMapStorage';

export class MissionBriefingModal {
    private modal: HTMLElement | null;
    private chapterBadge: HTMLElement | null;
    private title: HTMLElement | null;
    private subtitle: HTMLElement | null;
    private difficultyBadge: HTMLElement | null;
    private heroLabel: HTMLElement | null;
    private story: HTMLElement | null;
    private objectivesList: HTMLElement | null;
    private playerFaction: HTMLElement | null;
    private enemyFaction: HTMLElement | null;
    private startGold: HTMLElement | null;
    private startWood: HTMLElement | null;
    private startBtn: HTMLElement | null;
    private backBtn: HTMLElement | null;

    private selectedScenarioId: string | null = null;
    private refreshIconsFn?: (el?: HTMLElement) => void;
    private onStartGameCallback?: (scenarioId: string) => void;

    constructor(
        refreshIcons?: (el?: HTMLElement) => void,
        onStartGame?: (scenarioId: string) => void
    ) {
        this.modal = document.getElementById('mission-briefing-modal');
        this.chapterBadge = document.getElementById('briefing-chapter-badge');
        this.title = document.getElementById('briefing-title');
        this.subtitle = document.getElementById('briefing-subtitle');
        this.difficultyBadge = document.getElementById('briefing-difficulty-badge');
        this.heroLabel = document.getElementById('briefing-hero-label');
        this.story = document.getElementById('briefing-story');
        this.objectivesList = document.getElementById('briefing-objectives-list');
        this.playerFaction = document.getElementById('briefing-player-faction');
        this.enemyFaction = document.getElementById('briefing-enemy-faction');
        this.startGold = document.getElementById('briefing-start-gold');
        this.startWood = document.getElementById('briefing-start-wood');
        this.startBtn = document.getElementById('briefing-start-btn');
        this.backBtn = document.getElementById('briefing-back-btn');
        this.refreshIconsFn = refreshIcons;
        this.onStartGameCallback = onStartGame;

        if (this.startBtn) {
            this.startBtn.addEventListener('click', () => {
                if (!this.selectedScenarioId) return;
                this.hide();
                if (this.onStartGameCallback) {
                    this.onStartGameCallback(this.selectedScenarioId);
                }
            });
        }

        if (this.backBtn) {
            this.backBtn.addEventListener('click', () => this.hide());
        }
    }

    public show(scenarioId: string) {
        this.open(scenarioId);
    }

    public open(scenarioId: string) {
        let scenario: ScenarioConfig | undefined = Scenarios[scenarioId];
        if (!scenario) {
            const customMap = CustomMapStorage.getMap(scenarioId);
            if (customMap) {
                scenario = {
                    id: customMap.id,
                    name: customMap.name,
                    subtitle: customMap.subtitle || 'Custom Scenario',
                    description: customMap.description || 'User-crafted scenario',
                    storyBriefing: customMap.storyBriefing || 'Enter the battlefield and achieve the scenario objectives.',
                    campaign: 'Custom' as any,
                    chapterNumber: 1,
                    heroName:
                        customMap.playerFaction === 'Humans'
                            ? 'Paladin'
                            : customMap.playerFaction === 'Orcs'
                            ? 'Stormseer'
                            : customMap.playerFaction === 'Undead'
                            ? 'Grave Knight'
                            : 'Priestess',
                    heroType: 21,
                    playerFaction: customMap.playerFaction,
                    aiFaction: customMap.aiFaction,
                    aiDifficulty: customMap.aiDifficulty,
                    playerStart: customMap.playerStart || { gold: 200, wood: 200, stone: 0, food: 200 },
                    mapSize: { cols: customMap.cols, rows: customMap.rows },
                    objectives: customMap.objectives || [{ type: 'DestroyEnemy', description: 'Destroy the enemy headquarters' }]
                };
            }
        }

        if (!scenario || !this.modal) return;
        this.selectedScenarioId = scenarioId;

        if (this.chapterBadge) {
            this.chapterBadge.textContent =
                (scenario.campaign as any) === 'Custom' ? 'Custom Map' : `Chapter ${scenario.chapterNumber}`;
        }
        if (this.title) this.title.textContent = scenario.name;
        if (this.subtitle) this.subtitle.textContent = scenario.subtitle;
        if (this.difficultyBadge) {
            this.difficultyBadge.textContent = scenario.aiDifficulty;
            const diffClass =
                scenario.aiDifficulty === 'Easy'
                    ? 'diff-easy'
                    : scenario.aiDifficulty === 'Medium'
                    ? 'diff-medium'
                    : scenario.aiDifficulty === 'Hard'
                    ? 'diff-hard'
                    : 'diff-endless';
            this.difficultyBadge.className = `diff-badge ${diffClass}`;
        }
        if (this.heroLabel) this.heroLabel.textContent = `Commander: ${scenario.heroName}`;
        if (this.story) this.story.textContent = scenario.storyBriefing;

        if (this.objectivesList) {
            this.objectivesList.innerHTML = '';
            for (const obj of scenario.objectives) {
                const row = document.createElement('div');
                row.className = `briefing-obj-item ${obj.isOptional ? 'optional' : ''}`;
                const icon = obj.isOptional ? 'sparkles' : 'target';
                const label =
                    (obj.isOptional ? '[Optional] ' : '[Primary] ') +
                    (obj.description ||
                        (obj.type === 'DestroyEnemy'
                            ? 'Destroy the Enemy Base'
                            : obj.type === 'Survive'
                            ? `Hold out for ${obj.targetTime! / 60} minutes`
                            : obj.type === 'Gather'
                            ? `Harvest ${obj.targetAmount} ${obj.targetResource}`
                            : 'Escort the King to Safety'));
                row.innerHTML = `<i data-lucide="${icon}" style="width:14px; height:14px; flex-shrink:0;"></i> <span>${label}</span>`;
                this.objectivesList.appendChild(row);
            }
        }

        if (this.playerFaction) this.playerFaction.textContent = scenario.playerFaction;
        if (this.enemyFaction) this.enemyFaction.textContent = scenario.aiFaction;
        if (this.startGold) this.startGold.textContent = (scenario.playerStart?.gold ?? 200).toString();
        if (this.startWood) this.startWood.textContent = (scenario.playerStart?.wood ?? 200).toString();

        this.modal.classList.remove('hidden');
        if (this.refreshIconsFn) {
            this.refreshIconsFn(this.modal);
        }
    }

    public hide() {
        if (this.modal) {
            this.modal.classList.add('hidden');
        }
    }
}
