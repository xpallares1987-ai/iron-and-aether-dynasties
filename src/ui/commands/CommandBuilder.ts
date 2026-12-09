import type { Game } from '../../Game';
import type { CommandDef } from '../../core/Types';
import { HeroCommands, isHeroType } from './HeroCommands';
import { BuildingCommands, isBaseStructureType } from './BuildingCommands';
import { NeutralCommands, isNeutralOrWorldStructure } from './NeutralCommands';
import { SpecialUnitCommands, isSpecialUnitOrStructure } from './SpecialUnitCommands';
import { WorkerCommands } from './WorkerCommands';
import { UnitCommands } from './UnitCommands';

export interface CommandBuilderOptions {
    openHeroSheetModal: (heroId?: number) => void;
    openExchangeModal: () => void;
    openDoctrineModal: () => void;
    openRecipeBookModal: () => void;
    updateUI?: () => void;
}

export class CommandBuilder {
    private heroInventoryPanel!: HTMLElement;
    private heroLevelBadge!: HTMLElement;
    private heroXpBar!: HTMLElement;
    private heroXpText!: HTMLElement;
    private heroInventorySlots!: HTMLElement;
    private selectionName!: HTMLElement;
    private selectionPortrait!: HTMLImageElement;
    public options: CommandBuilderOptions;

    constructor(options: CommandBuilderOptions) {
        this.options = options;
        this.initDom();
    }

    private initDom() {
        this.heroInventoryPanel = document.getElementById('hero-inventory-panel')!;
        this.heroLevelBadge = document.getElementById('hero-level-badge')!;
        this.heroXpBar = document.getElementById('hero-xp-bar')!;
        this.heroXpText = document.getElementById('hero-xp-text')!;
        this.heroInventorySlots = document.getElementById('hero-inventory-slots')!;
        this.selectionName = document.getElementById('selection-name')!;
        this.selectionPortrait = document.getElementById('selection-portrait') as HTMLImageElement;
    }

    public buildCommands(game: Game, primaryType: number, selection: number[]): (CommandDef | null)[] {
        if (!this.heroInventoryPanel) this.initDom();
        const commandSlots: (CommandDef | null)[] = Array(9).fill(null);
        const heroInventoryPanel = this.heroInventoryPanel;
        const heroLevelBadge = this.heroLevelBadge;
        const heroXpBar = this.heroXpBar;
        const heroXpText = this.heroXpText;
        const heroInventorySlots = this.heroInventorySlots;
        const selectionName = this.selectionName;
        const selectionPortrait = this.selectionPortrait;
        const openExchangeModal = this.options.openExchangeModal;
        const openDoctrineModal = this.options.openDoctrineModal;
        const openRecipeBookModal = this.options.openRecipeBookModal;
        const updateUI = this.options.updateUI || (() => {});

        if (isBaseStructureType(primaryType)) {
            BuildingCommands.buildBaseStructureCommands(
                game,
                primaryType,
                selection,
                commandSlots,
                selectionName,
                updateUI,
                openDoctrineModal
            );
        } else if (isHeroType(primaryType)) {
            HeroCommands.buildHeroCommands(
                game,
                primaryType,
                commandSlots,
                {
                    heroInventoryPanel,
                    heroLevelBadge,
                    heroXpBar,
                    heroXpText,
                    heroInventorySlots,
                    selectionName,
                    selectionPortrait
                },
                this.options
            );
        } else if (isNeutralOrWorldStructure(primaryType)) {
            NeutralCommands.buildNeutralCommands(
                game,
                primaryType,
                selection,
                commandSlots,
                selectionName,
                heroInventoryPanel,
                updateUI,
                openExchangeModal,
                openRecipeBookModal
            );
        } else if (isSpecialUnitOrStructure(primaryType)) {
            SpecialUnitCommands.buildSpecialUnitCommands(
                game,
                primaryType,
                selection,
                commandSlots,
                selectionName,
                heroInventoryPanel,
                heroInventorySlots,
                updateUI
            );
        } else {
            heroInventoryPanel.classList.add('hidden');
            heroInventorySlots.removeAttribute('data-invsig');

            if (primaryType === 1) { // Worker / Peon / Wisp / Acolyte
                WorkerCommands.buildWorkerCommands(game, selection, commandSlots, updateUI);
            }

            UnitCommands.buildUnitCommands(game, primaryType, selection, commandSlots, updateUI);
        }

        return commandSlots;
    }
}
