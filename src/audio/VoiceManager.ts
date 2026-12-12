import { simulationRandom } from '../core/DeterministicRandom';
import { Game } from '../Game';
import { UnitType, Faction, Transform } from '../ecs/Components';

export type VoicePriority = 'NORMAL' | 'ANNOYED' | 'HERO' | 'ALERT';

interface UnitDialoguePool {
    select: string[];
    order: string[];
    annoyed: string[];
}

export class VoiceManager {
    public game: Game;
    public voiceVolume: number = 1.0;
    public isMuted: boolean = false;

    public get volume(): number {
        return this.voiceVolume;
    }
    public set volume(v: number) {
        this.voiceVolume = v;
    }

    public get enabled(): boolean {
        return !this.isMuted;
    }
    public set enabled(val: boolean) {
        this.isMuted = !val;
        if (this.isMuted && this.synth) {
            this.synth.cancel();
            this.isSpeaking = false;
        }
    }

    private synth: SpeechSynthesis | null = null;
    private voices: SpeechSynthesisVoice[] = [];
    private lastSpokenTime: number = 0;
    private currentPriority: VoicePriority = 'NORMAL';
    private isSpeaking: boolean = false;

    // Consecutive click tracking per entity
    private clickHistory: Map<number, { count: number; lastTime: number }> = new Map();

    constructor(game: Game) {
        this.game = game;
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            this.synth = window.speechSynthesis;
            this.loadVoices();
            if (this.synth.onvoiceschanged !== undefined) {
                this.synth.onvoiceschanged = () => this.loadVoices();
            }
        }
    }

    private loadVoices() {
        if (!this.synth) return;
        this.voices = this.synth.getVoices();
    }

    // Faction-specific Voice Line Dictionaries
    private humanLines: Record<number, UnitDialoguePool> = {
        0: { // Fighter / Footman
            select: ["Ready for battle!", "Yes, sir?", "Orders, commander?", "For the King!"],
            order: ["To victory!", "For the realm!", "Charge!", "Attack!"],
            annoyed: ["Are you still clicking me?", "I'm looking for a real fight, not a poke war!", "My armor is getting scuffed!"]
        },
        1: { // Peasant / Worker
            select: ["Ready to work!", "Yes, milord?", "What is it?", "More work?"],
            order: ["Right away, sir!", "Off I go!", "I can do that!", "On my way!"],
            annoyed: ["Help, help, I'm being repressed!", "You're the king? Well I didn't vote for you!", "Can't a man get some peace?"]
        },
        2: { // Archer
            select: ["I stand ready.", "Awaiting orders.", "Target in sight.", "My bow is yours."],
            order: ["Arrow loosed!", "Striking true!", "No one escapes my aim!", "Direct hit!"],
            annoyed: ["Point that mouse somewhere else!", "I don't shoot allies, usually.", "My quiver is full, my patience is not!"]
        },
        3: { // Knight
            select: ["For honor and glory!", "I ride for the King!", "My sword is sworn."],
            order: ["Ride them down!", "No mercy for evil!", "Charge with haste!", "For the realm!"],
            annoyed: ["My steed does not appreciate your incessant clicking!", "Is this a knightly test?", "To battle, or not to battle?!"]
        },
        15: { // King
            select: ["I lead my people!", "For the realm!", "Crown and kingdom!", "What is your counsel?"],
            order: ["For glory!", "Smite our enemies!", "Advance!", "Victory is ours!"],
            annoyed: ["Do not test royal patience!", "It's good to be the king, until you start clicking!", "Off with your pointer!"]
        },
        21: { // Paladin
            select: ["The Light is my strength!", "I am the hammer of Justice!", "Justice shall prevail!"],
            order: ["By the Holy Light!", "Smite the wicked!", "Purify them!", "In the Light's name!"],
            annoyed: ["The Light is patient, I am becoming less so!", "Have faith, and stop poking!", "May the Light guide your cursor elsewhere!"]
        },
        28: { // Mage
            select: ["Knowledge is power!", "The arcane calls.", "State your wish.", "Magic flows."],
            order: ["Arcane fury!", "Feel the burn!", "Elements obey me!", "Casting forth!"],
            annoyed: ["Do not disturb my incantations!", "One more click and you're a sheep!", "Abracadabra, go away!"]
        }
    };

    private orcLines: Record<number, UnitDialoguePool> = {
        8: { // Grunt
            select: ["My axe is ready!", "Krag-nar!", "What?", "Ashen Clans stand tall!"],
            order: ["Krag-nar!", "Blood and thunder!", "For the Ashen Clans!", "Crush them!"],
            annoyed: ["Stop poking me or I smash your screen!", "What is that clicking noise?!", "Me getting very angry!"]
        },
        9: { // Peon
            select: ["Ready to haul!", "What you want?", "Ready to work!", "Grak-ta!"],
            order: ["Work, work!", "Me do it!", "Be right back!", "Off I go!"],
            annoyed: ["Me not that kind of worker!", "Stop poking me!", "Why you keep tapping me?!"]
        },
        12: { // Troll Headhunter
            select: ["Who you want me kill?", "Got an itch for fightin'!", "Zin-kal!", "Speak, hunter."],
            order: ["Tear 'em up!", "Right on target!", "Spear to the heart!", "Ha ha, watch this!"],
            annoyed: ["Keep pokin' and I throw spear at you!", "You be makin' spirits dizzy!", "Leave da hunter alone!"]
        },
        24: { // Hornbound
            select: ["The spirits guide me.", "Strength and honor.", "Peace be with you.", "The earth mother walks with us."],
            order: ["For the ancestors!", "Stampede!", "Crush their bones!", "May our hooves thunder!"],
            annoyed: ["You are testing the totem's balance.", "Even the earth mother loses her temper.", "Do not provoke the bull!"]
        },
        6: { // Shaman
            select: ["Storm, earth, and fire!", "Spirits are restless.", "What is your wish?", "The elements speak."],
            order: ["Lightning strike!", "For the spirits!", "Zap them down!", "The storm guides us!"],
            annoyed: ["You summon lightning on your own head!", "The spirits are complaining about you!", "Stop! Static electricity is building!"]
        },
        34: { // Stormseer
            select: ["I see all.", "The future unfolds.", "Wisdom of the ancestors.", "The winds whisper."],
            order: ["The storm answers!", "Ancestors guide my hand!", "Thunder strikes!", "Behold the vision!"],
            annoyed: ["I foresaw you doing that... and it still annoys me!", "My visions did not include this foolishness!", "Quit it!"]
        }
    };

    private undeadLines: Record<number, UnitDialoguePool> = {
        18: { // Ritualist
            select: ["My life for the Pale Sovereign!", "The shadows beckon.", "I wish only to serve.", "Thy will be done."],
            order: ["Gladly...", "For the Pale Dominion!", "The ritual begins!", "As ordained!"],
            annoyed: ["I give my life, but must you take my sanity too?", "My cult didn't prepare me for this.", "The dark pact didn't mention this much poking!"]
        },
        17: { // Ghoul
            select: ["Me hungry...", "Flesh!", "Must feed...", "Master?"],
            order: ["Rend and tear!", "Eat bones!", "Meat for the master!", "Feed now!"],
            annoyed: ["Stop clicking! Me bite pointer off!", "Your finger looks delicious...", "Grrr, mouse cursor crunchy!"]
        },
        25: { // Crypt Fiend
            select: ["From the web...", "Scuttle forward.", "The Chitinborn rise.", "We weave death."],
            order: ["Spinning web!", "Inject the venom!", "Burrow and strike!", "Ensnared!"],
            annoyed: ["I have eight legs and no patience for this.", "You are caught in an annoying web!", "Hsssss! Stop it!"]
        },
        20: { // Fleshhulk
            select: ["Me smell fresh meat!", "We are one!", "What we smash?", "All stitched up!"],
            order: ["Meat hook!", "Tear them apart!", "More meat for the grinder!", "Smash good!"],
            annoyed: ["Too many heads, too much clicking!", "You making my stitches itch!", "We gonna sit on you!"]
        },
        19: { // Necromancer
            select: ["The dead shall rise!", "As the Master commands.", "Speak, mortal.", "Darkness spreads."],
            order: ["Rise from your grave!", "Dark magic consumes!", "Curse them!", "Suffer!"],
            annoyed: ["I could raise better commanders from a graveyard!", "Quit it, or I turn your bones into dust!", "The dead are resting, why aren't you?"]
        },
        36: { // Grave Knight
            select: ["Death approaches!", "The frozen wastes call.", "Speak, before I raise you as a corpse!", "Death is eternal."],
            order: ["Feel death's chill!", "Ride for the Pale Dominion!", "No escape from doom!", "To the grave!"],
            annoyed: ["I died once already, leave me be!", "The Pale Dominion will not be mocked by a mouse cursor!", "You dare test the champion of death?!"]
        },
        37: { // Rimecaller
            select: ["The chill of the grave...", "All will freeze!", "My power is absolute.", "I am eternal frost."],
            order: ["Freeze their souls!", "Embrace the cold!", "Perish in frost!", "Zero degrees!"],
            annoyed: ["My icy wrath will freeze your fingers solid!", "Do not disturb eternity!", "Cold... calculating... and thoroughly irritated!"]
        }
    };

    private nightElfLines: Record<number, UnitDialoguePool> = {
        39: { // Wisp
            select: ["*Chime hum*", "*Soft glow*", "*Harmonic hum*"],
            order: ["*Swift chime*", "*Harmonic flash*"],
            annoyed: ["*High pitched vibration*", "*Sparks fly*"]
        },
        41: { // Archer
            select: ["I stand ready.", "In the shadows.", "By the Silver Moon.", "Awaiting the signal."],
            order: ["Swiftly!", "For Sunscorch!", "Arrow of the moon!", "Strike true!"],
            annoyed: ["The forest is peaceful, why aren't you?", "My arrow has your name on it!", "Aurelia grant me patience..."]
        },
        42: { // Moonstalker
            select: ["The moon shines bright.", "My panther is restless.", "Lead on.", "The hunt begins."],
            order: ["Pounce!", "By the moon's grace!", "Hunt them down!", "Swift as the night!"],
            annoyed: ["My panther wants to eat your cursor.", "Quit poking, you're ruining my night vision!", "The moonstalker is not a toy!"]
        },
        22: { // Treant
            select: ["Roots stir.", "Nature awakens.", "The forest groans.", "Ancient strength."],
            order: ["Crush them!", "Nature strikes!", "Branch and bark!", "Trample!"],
            annoyed: ["I am wooden, but my patience is wearing thin.", "Keep tapping and I branch out into violence!", "Leaves are rustling with anger!"]
        },
        23: { // Briarkin
            select: ["Is there trouble?", "Ah, the great outdoors!", "For the trees!", "Greeting, friend."],
            order: ["Poison their veins!", "Nature's retribution!", "Begone, defilers!", "Swift as a doe!"],
            annoyed: ["I'm not a pony, stop poking!", "Keep that up and I will poison your keyboard!", "Nature calls... for you to stop!"]
        },
        40: { // Forest Avatar
            select: ["Nature's champion speaks!", "The sacred grove shall thrive!", "Aurelia guides my branch!", "I guard the realm."],
            order: ["The wrath of nature!", "Overgrow!", "Root and ruin!", "Cleanse the blight!"],
            annoyed: ["You provoke the ancient forest at your peril!", "Even centuries of meditation cannot endure this clicking!", "Begone, annoying mortal!"]
        }
    };

    private heroAbilityShouts: Record<string, string> = {
        'BattleCry': "For the realm and the crown!",
        'Meteor': "Rain fire from the heavens!",
        'Reinforce': "To our aid, royal guard!",
        'Heal': "The Light shall mend thy wounds!",
        'Smite': "By the wrath of the Holy Light, be purged!",
        'Fireball': "Burn to cinders!",
        'Blizzard': "Freezing blizzard, consume them!",
        'ChainLightning': "Feel the wrath of the storm!",
        'FeralSpirit': "Spirits of the wild, rise!",
        'DeathCoil': "Death claims your soul!",
        'AnimateDead': "Rise and serve the Pale Dominion!",
        'DeathPact': "Your essence is mine!",
        'FrostNova': "Glacial freeze!",
        'FrostArmor': "Armor of solid ice!",
        'DeathAndDecay': "Decay and rot!",
        'DarkRitual': "Dark energies empower me!",
        'Overgrowth': "Sprout, eternal forest!",
        'EntanglingRoots': "Roots of the earth, bind our foes!"
    };

    private factionAlerts: Record<number, { attack: string; supply: string; gold: string; heroDown: string }> = {
        0: { // Humans
            attack: "Our town is under attack!",
            supply: "Build more farms!",
            gold: "We need more gold, Sire!",
            heroDown: "Our hero has fallen!"
        },
        1: { // Orcs
            attack: "We are under attack!",
            supply: "Need more burrows, chief!",
            gold: "Not enough gold!",
            heroDown: "Our chieftain has fallen!"
        },
        2: { // Undead
            attack: "The necropolis is under siege!",
            supply: "Summon more ziggurats!",
            gold: "More gold is required!",
            heroDown: "Our champion has fallen!"
        },
        3: { // Verdant Wardens
            attack: "The sacred grove is attacked!",
            supply: "Grow more moon wells!",
            gold: "Nature lacks gold!",
            heroDown: "Our avatar has fallen!"
        }
    };

    public onUnitSelected(entityId: number) {
        if (this.isMuted || this.voiceVolume <= 0) return;
        const now = performance.now();

        // Track click history for annoyed lines
        let history = this.clickHistory.get(entityId);
        if (!history || (now - history.lastTime) > 2500) {
            history = { count: 1, lastTime: now };
        } else {
            history.count++;
            history.lastTime = now;
        }
        this.clickHistory.set(entityId, history);

        const faction = Faction[entityId];
        const uType = UnitType[entityId];
        const pool = this.getUnitPool(faction, uType);
        if (!pool) return;

        let text: string;
        let priority: VoicePriority = 'NORMAL';

        if (history.count >= 4 && pool.annoyed.length > 0) {
            priority = 'ANNOYED';
            text = pool.annoyed[(history.count - 4) % pool.annoyed.length];
        } else {
            text = pool.select[Math.floor(simulationRandom() * pool.select.length)];
        }

        this.speakUnit(entityId, text, faction, priority);
    }

    public onUnitOrder(entityId: number) {
        if (this.isMuted || this.voiceVolume <= 0) return;
        const now = performance.now();
        if (now - this.lastSpokenTime < 900 && this.isSpeaking) return; // Don't spam orders

        const faction = Faction[entityId];
        const uType = UnitType[entityId];
        const pool = this.getUnitPool(faction, uType);
        if (!pool || pool.order.length === 0) return;

        const text = pool.order[Math.floor(simulationRandom() * pool.order.length)];
        this.speakUnit(entityId, text, faction, 'NORMAL');
    }

    public onHeroCast(abilityName: string, entityId: number) {
        if (this.isMuted || this.voiceVolume <= 0) return;
        const shout = this.heroAbilityShouts[abilityName];
        if (!shout) return;
        const faction = Faction[entityId];
        this.speakUnit(entityId, shout, faction, 'HERO');
    }

    public onAlert(type: 'attack' | 'supply' | 'gold' | 'heroDown', faction: number) {
        if (this.isMuted || this.voiceVolume <= 0) return;
        const alerts = this.factionAlerts[faction] || this.factionAlerts[0];
        const text = alerts[type];
        if (!text) return;

        // Base location for speech bubble
        const bx = faction === 0 ? this.game.mapManager.playerBase.x : this.game.mapManager.enemyBase.x;
        const by = faction === 0 ? this.game.mapManager.playerBase.y : this.game.mapManager.enemyBase.y;

        this.speakDirect(text, faction, 'ALERT', bx, by);
    }

    private getUnitPool(faction: number, uType: number): UnitDialoguePool | null {
        if (faction === 0) return this.humanLines[uType] || this.humanLines[0];
        if (faction === 1) return this.orcLines[uType] || this.orcLines[8];
        if (faction === 2) return this.undeadLines[uType] || this.undeadLines[17];
        if (faction === 3) return this.nightElfLines[uType] || this.nightElfLines[41];
        return this.humanLines[uType] || null;
    }

    public speakUnit(entityId: number, text: string, faction: number, priority: VoicePriority) {
        const x = Transform.x[entityId];
        const y = Transform.y[entityId];
        this.speakDirect(text, faction, priority, x, y, entityId);
    }

    public speakDirect(text: string, faction: number, priority: VoicePriority, x?: number, y?: number, entityId: number = -1) {
        if (this.isMuted || this.voiceVolume <= 0) return;
        const now = performance.now();

        // Priority management
        if (this.isSpeaking && priority === 'NORMAL' && (now - this.lastSpokenTime < 1000)) {
            return;
        }

        // Spawn In-World Floating Speech Bubble
        if (x !== undefined && y !== undefined && this.game.renderManager) {
            const factionColors = [0xfbbf24, 0xef4444, 0xa855f7, 0x22c55e];
            const color = factionColors[faction] || 0xffffff;
            this.game.renderManager.spawnSpeechBubble(x, y, text, color, entityId);
        }

        if (!this.synth) return;

        try {
            const priorityWeight: Record<VoicePriority, number> = {
                'NORMAL': 1,
                'ANNOYED': 2,
                'HERO': 3,
                'ALERT': 4
            };

            if (this.isSpeaking) {
                if (priorityWeight[priority] > priorityWeight[this.currentPriority]) {
                    this.synth.cancel();
                } else {
                    return;
                }
            }

            const utterance = new SpeechSynthesisUtterance(text);
            utterance.volume = Math.min(1.0, this.voiceVolume * this.game.audio.masterVolume);

            // Faction-tailored speech modulation
            if (faction === 0) { // Humans: crisp, heroic
                utterance.pitch = 1.05;
                utterance.rate = 1.05;
            } else if (faction === 1) { // Orcs: deep, gruff, slower
                utterance.pitch = 0.65;
                utterance.rate = 0.90;
            } else if (faction === 2) { // Undead: hollow, eerie, raspy
                utterance.pitch = 0.75;
                utterance.rate = 0.85;
            } else if (faction === 3) { // Verdant Wardens: melodic, mystical, higher
                utterance.pitch = 1.25;
                utterance.rate = 1.0;
            }

            if (this.voices.length > 0) {
                // Pick an English voice
                const enVoice = this.voices.find(v => v.lang.startsWith('en')) || this.voices[0];
                if (enVoice) utterance.voice = enVoice;
            }

            this.isSpeaking = true;
            this.lastSpokenTime = now;
            this.currentPriority = priority;

            utterance.onend = () => {
                this.isSpeaking = false;
            };
            utterance.onerror = () => {
                this.isSpeaking = false;
            };

            this.synth.speak(utterance);
        } catch (e) {
            console.warn("Speech synthesis error", e);
            this.isSpeaking = false;
        }
    }
}
