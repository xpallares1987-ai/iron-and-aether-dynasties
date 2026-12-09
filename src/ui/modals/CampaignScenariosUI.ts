import { Scenarios } from '../../config/Scenarios';
import { CustomMapStorage } from '../../editor/CustomMapStorage';
import type { CustomMapData } from '../../config/CustomScenarioTypes';

export type CampaignTabType = 'Humans' | 'Undead' | 'Orcs' | 'NightElves' | 'HighSeas' | 'Skirmish' | 'Custom';

export class CampaignScenariosUI {
    private container: HTMLElement | null;
    private tabsContainer: HTMLElement | null;
    private progressSummary: HTMLElement | null;
    private currentTab: CampaignTabType = 'Humans';

    private onOpenBriefing: (scenarioId: string) => void;
    private onOpenEditor: (customMap?: CustomMapData) => void;
    private playClickSound: () => void;
    private playHoverSound: () => void;
    private refreshIconsFn?: (el?: HTMLElement) => void;

    constructor(
        onOpenBriefing: (scenarioId: string) => void,
        onOpenEditor: (customMap?: CustomMapData) => void,
        playClickSound: () => void,
        playHoverSound: () => void,
        refreshIcons?: (el?: HTMLElement) => void
    ) {
        this.container = document.getElementById('scenarios-container');
        this.tabsContainer = document.getElementById('campaign-tabs');
        this.progressSummary = document.getElementById('campaign-progress-summary');
        this.onOpenBriefing = onOpenBriefing;
        this.onOpenEditor = onOpenEditor;
        this.playClickSound = playClickSound;
        this.playHoverSound = playHoverSound;
        this.refreshIconsFn = refreshIcons;

        this.initTabs();
    }

    private initTabs() {
        if (!this.tabsContainer) return;
        const tabs = this.tabsContainer.querySelectorAll<HTMLButtonElement>('.camp-tab');
        tabs.forEach(tab => {
            tab.addEventListener('click', () => {
                tabs.forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                this.currentTab = (tab.getAttribute('data-campaign') as CampaignTabType) || 'Humans';
                this.playClickSound();
                this.render();
            });
        });
    }

    public render() {
        if (!this.container) return;
        this.container.innerHTML = '';

        if (this.currentTab === 'Custom') {
            this.renderCustomMaps();
            return;
        }

        const savedProgress = localStorage.getItem('rts_completed_scenarios');
        const completedScenarios: string[] = savedProgress ? JSON.parse(savedProgress) : [];

        const savedStars = localStorage.getItem('rts_scenario_stars');
        const starRecord: Record<string, number> = savedStars ? JSON.parse(savedStars) : {};

        const unlocked = new Set<string>();
        for (const key of Object.keys(Scenarios)) {
            if (Scenarios[key].unlockedByDefault) unlocked.add(key);
        }
        for (const completed of completedScenarios) {
            if (Scenarios[completed]?.unlocks) {
                Scenarios[completed].unlocks!.forEach(id => unlocked.add(id));
            }
        }

        const totalScenarios = Object.keys(Scenarios).length;
        const completedCount = completedScenarios.length;
        if (this.progressSummary) {
            this.progressSummary.textContent = `Campaign Progress: ${completedCount} / ${totalScenarios} Completed`;
        }

        const filtered = Object.keys(Scenarios).filter(k => {
            if (k === 'archipelago_sirens') {
                return this.currentTab === 'HighSeas' || this.currentTab === 'Skirmish';
            }
            return Scenarios[k].campaign === this.currentTab;
        });

        for (const key of filtered) {
            const scenario = Scenarios[key];
            const isUnlocked = unlocked.has(key);
            const stars = starRecord[key] || 0;

            const card = document.createElement('div');
            card.className = `scenario-card ${isUnlocked ? '' : 'locked'}`;

            const diffClass =
                scenario.aiDifficulty === 'Easy'
                    ? 'diff-easy'
                    : scenario.aiDifficulty === 'Medium'
                    ? 'diff-medium'
                    : scenario.aiDifficulty === 'Hard'
                    ? 'diff-hard'
                    : 'diff-endless';

            const starsHtml =
                stars > 0
                    ? `<div class="scenario-stars">${'⭐'.repeat(stars)}</div>`
                    : isUnlocked
                    ? '<span style="color:#9ca3af; font-size:0.75rem;">Not Played</span>'
                    : '<span style="color:#ef4444; font-size:0.75rem;"><i data-lucide="lock" style="width:12px; height:12px; display:inline-block; vertical-align:middle;"></i> Locked</span>';

            card.innerHTML = `
                <div class="scenario-card-header">
                    <span class="scenario-card-chapter">Chapter ${scenario.chapterNumber}</span>
                    <span class="diff-badge ${diffClass}">${scenario.aiDifficulty}</span>
                </div>
                <h3 class="scenario-card-title">${scenario.name}</h3>
                <div class="scenario-card-subtitle">${scenario.subtitle}</div>
                <div class="scenario-card-desc">${scenario.description}</div>
                <div class="scenario-card-footer">
                    <span style="color:#94a3b8; font-size:0.75rem;"><i data-lucide="crown" style="width:12px; height:12px; display:inline-block; vertical-align:middle; margin-right:3px;"></i> ${scenario.heroName}</span>
                    ${starsHtml}
                </div>
            `;

            if (isUnlocked) {
                card.onclick = () => {
                    this.playClickSound();
                    this.onOpenBriefing(key);
                };
                card.onmouseenter = () => this.playHoverSound();
            }

            this.container.appendChild(card);
        }

        if (this.refreshIconsFn) {
            this.refreshIconsFn(this.container);
        }
    }

    private renderCustomMaps() {
        if (!this.container) return;
        const customMaps = CustomMapStorage.getAllMaps();

        // 1. Create New Map Card
        const newCard = document.createElement('div');
        newCard.className = 'scenario-card';
        newCard.style.border = '2px dashed #fbbf24';
        newCard.style.display = 'flex';
        newCard.style.flexDirection = 'column';
        newCard.style.alignItems = 'center';
        newCard.style.justifyContent = 'center';
        newCard.style.cursor = 'pointer';
        newCard.style.minHeight = '160px';
        newCard.innerHTML = `
            <div style="font-size: 2.2rem; margin-bottom: 6px;">🛠️</div>
            <h3 style="color: #fbbf24; margin: 0 0 4px 0; font-size: 1.15rem;">+ New Custom Map</h3>
            <p style="color: #9ca3af; font-size: 0.8rem; text-align: center; margin: 0;">Open Map Editor & Craft Scenario</p>
        `;
        newCard.onclick = () => {
            this.playClickSound();
            this.onOpenEditor();
        };
        this.container.appendChild(newCard);

        // 2. Render all custom maps
        for (const map of customMaps) {
            const card = document.createElement('div');
            card.className = 'scenario-card';

            const diffClass =
                map.aiDifficulty === 'Easy'
                    ? 'diff-easy'
                    : map.aiDifficulty === 'Medium'
                    ? 'diff-medium'
                    : map.aiDifficulty === 'Hard'
                    ? 'diff-hard'
                    : 'diff-endless';

            card.innerHTML = `
                <div class="scenario-card-header">
                    <span class="scenario-card-chapter">${map.cols}x${map.rows}</span>
                    <span class="diff-badge ${diffClass}">${map.aiDifficulty}</span>
                </div>
                <h3 class="scenario-card-title">${map.name}</h3>
                <div class="scenario-card-subtitle">${map.subtitle || 'Custom Map'}</div>
                <div class="scenario-card-desc">${map.description || 'User-created scenario'}</div>
                <div class="scenario-card-footer" style="display:flex; justify-content:space-between; align-items:center;">
                    <span style="color:#94a3b8; font-size:0.75rem;"><i data-lucide="shield" style="width:12px; height:12px; display:inline-block; vertical-align:middle;"></i> ${map.playerFaction} vs ${map.aiFaction}</span>
                    <button class="secondary-btn btn-edit-map-card" style="padding: 2px 8px; font-size: 0.75rem; background: #2563eb; color: #fff; border-color: #60a5fa;">✏️ Edit</button>
                </div>
            `;

            card.onclick = (e) => {
                if ((e.target as HTMLElement).classList.contains('btn-edit-map-card')) {
                    e.stopPropagation();
                    this.playClickSound();
                    this.onOpenEditor(map);
                    return;
                }
                this.playClickSound();
                this.onOpenBriefing(map.id);
            };

            this.container.appendChild(card);
        }

        if (this.refreshIconsFn) {
            this.refreshIconsFn(this.container);
        }
    }
}
