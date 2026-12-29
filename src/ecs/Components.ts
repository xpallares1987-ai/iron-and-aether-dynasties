export const MAX_ENTITIES = 10000;

export const Transform = {
    x: new Float32Array(MAX_ENTITIES),
    y: new Float32Array(MAX_ENTITIES),
    z: new Float32Array(MAX_ENTITIES),
    prevX: new Float32Array(MAX_ENTITIES),
    prevY: new Float32Array(MAX_ENTITIES),
    rotation: new Float32Array(MAX_ENTITIES)
};

export const Velocity = {
    x: new Float32Array(MAX_ENTITIES),
    y: new Float32Array(MAX_ENTITIES),
    z: new Float32Array(MAX_ENTITIES)
};

export const Render = {
    color: new Uint32Array(MAX_ENTITIES),
    radius: new Float32Array(MAX_ENTITIES)
};

export const Combat = {
    hp: new Float32Array(MAX_ENTITIES),
    maxHp: new Float32Array(MAX_ENTITIES),
    damage: new Float32Array(MAX_ENTITIES),
    attackCooldown: new Float32Array(MAX_ENTITIES),
    attackRange: new Float32Array(MAX_ENTITIES),
    damageType: new Uint8Array(MAX_ENTITIES),
    armorType: new Uint8Array(MAX_ENTITIES)
};

export const StatusEffects = {
    poisonTimer: new Float32Array(MAX_ENTITIES),
    burnTimer: new Float32Array(MAX_ENTITIES),
    slowTimer: new Float32Array(MAX_ENTITIES),
    stunTimer: new Float32Array(MAX_ENTITIES),
    silenceTimer: new Float32Array(MAX_ENTITIES),
    regenTimer: new Float32Array(MAX_ENTITIES),
    rootTimer: new Float32Array(MAX_ENTITIES),
    speedTimer: new Float32Array(MAX_ENTITIES),
    freezeTimer: new Float32Array(MAX_ENTITIES),
    submerged: new Uint8Array(MAX_ENTITIES),
    stoneForm: new Uint8Array(MAX_ENTITIES),
    militiaTimer: new Float32Array(MAX_ENTITIES),
    uprooted: new Uint8Array(MAX_ENTITIES)
};

export const Faction = new Uint8Array(MAX_ENTITIES);
// Uint16: unit type IDs go past 255 (power generators are 260-263); a Uint8 column
// silently wrapped them onto towers and town halls.
export const UnitType = new Uint16Array(MAX_ENTITIES); // 0=Fighter, 1=Worker, 2=Archer, 3=Projectile, 4=Tower, 5=Base, 6=Healer, 7=Barracks, 8=Cavalry, 9=Blacksmith, 10=Castle, 11=Wall, 12=Pikeman, 13=Catapult, 14=Explosive Projectile, 15=King, 16=Skeleton, 17=SkeletonArcher, 18=Zombie, 19=Necromancer, 20=GiantZombie, 21=Paladin, 22=CannonTower, 23=MagicTower, 24=Stormwing, 25=BoneDragon, 26=BatteringRam, 27=CarrionCart, 28=Mage, 29=SiegeWorkshop, 30=LumberMill, 31=GoldMine, 32=Gate, 34=Stormseer, 35=TotemWolf, 36=GraveKnight, 37=Rimecaller, 38=Corpse, 39=RootedGoldMine, 40=ForestAvatar, 41=Moonstalker, 42=SylvanArcher, 43=Briarkin, 44=BoughBallista, 45=GuardTower, 46=Shipyard, 47=Battleship, 48=Frigate, 49=TransportShip, 50=AirTransport, 51=Tavern, 52=Altar, 53=Caskwarden, 54=DarkRanger, 55=NavalProjectile, 56=BoneGalleon, 57=WraithRaider, 58=OrcJuggernaut, 59=RaiderSkiff, 60=DragonTurtle, 61=GlaiveClipper, 62=Stoneshrike, 63=RimeDrake, 64=AshwingRider, 65=AetherSkiff, 66=ThornwingRider, 67=Twinmaw, 68=Aviary, 69=Bestiary, 70=Boneyard, 71=AncientOfWind, 72=CursedDock, 73=OrcShipyard, 74=ElvenAnchorage, 75=Keep, 76=Stronghold, 77=Fortress, 78=HallsOfTheDead, 79=BlackCitadel, 80=TreeOfAges, 81=TreeOfEternity, 82=Militia, 83=GnollWarden, 84=ForestKobold, 85=WildBoar, 86=OgreMage, 87=RockGolem, 88=FrostWolf, 89=DragonWhelp, 90=FleshhulkMarauder, 91=SeaGiant, 92=MountainTitan, 93=DragonBroodmother, 94=SeaLeviathan, 95=FountainOfHealth, 96=FountainOfMana, 97=GearlingMerchant, 143=TunnelBorer, 144=EarthShaker, 145=TransitTube, 146=ShadowInfiltrator, 147=MasterSaboteur, 148=ShadowGuild, 149=CentaurClan, 150=GearlingFreeCity, 151=FrostTrollEnclave, 152=CentaurOutrider, 153=GearlingRocketeer, 154=TrollIceBerserker, 155=PyreLordIgnis, 156=AbyssalKraken, 157=VoidSovereign, 158=CrushingTentacle, 159=Voidling, 160=FactionFlagship, 161=PlunderChest, 162=CelestialAscensionShrine, 163=TrialGuardianBoss, 164=DeathTurret, 165=ScrapGolem, 166=BioLeviathan, 167=LeyLineShrine, 168=CoastalCannon, 169=SunkenShipwreck

export const CreepState = {
    spawnX: new Float32Array(MAX_ENTITIES),
    spawnY: new Float32Array(MAX_ENTITIES),
    leashDist: new Float32Array(MAX_ENTITIES),
    isSleeping: new Uint8Array(MAX_ENTITIES),
    isLeashing: new Uint8Array(MAX_ENTITIES),
    campTier: new Uint8Array(MAX_ENTITIES), // 0=Green, 1=Orange, 2=Red, 3=Boss
    bossAbilityTimer: new Float32Array(MAX_ENTITIES)
};
export const WorkerState = new Uint8Array(MAX_ENTITIES); // 0=Gold, 1=RetGold, 2=Wood, 3=RetWood, 4=Stone, 5=RetStone, 6=Build, 7=Entangle, 8=Possess, 9=Repair
export const WorkerTargetEntity = new Int32Array(MAX_ENTITIES).fill(-1);
export const ConstructionProgress = new Float32Array(MAX_ENTITIES); // 0 = done/not building, >0 = building progress
export const ConstructionTime = new Float32Array(MAX_ENTITIES); // Seconds one builder needs for 0 -> 100 % (0 = use the default)
export const ConstructionAutoBuild = new Uint8Array(MAX_ENTITIES); // 1 = the site raises itself (Undead / Night Elves / AI builds without workers)
export const MaterializeTimer = new Float32Array(MAX_ENTITIES); // Seconds left before a summoned / hired unit can act (0 = ready)
export const MaterializeTotal = new Float32Array(MAX_ENTITIES); // Full materialization time, for the progress bar
export const CarryAmount = new Uint8Array(MAX_ENTITIES); 
export const CarryType = new Uint8Array(MAX_ENTITIES); // 0 = Gold, 1 = Wood, 2 = Stone
export const MineCooldown = new Float32Array(MAX_ENTITIES);

// --- Garrison & Transports ---
export const Garrison: Map<number, number[]> = new Map(); // Building / Transport ID -> Array of passenger unit IDs
export const GarrisonedIn = new Int32Array(MAX_ENTITIES).fill(-1); // Unit ID -> Building / Transport ID (-1 = in world)

// --- Fortifications & Gates ---
export const FortificationState = {
    // For Gates (UnitType 32): 0 = Auto-Open (smart), 1 = Force Open, 2 = Barred/Locked (+50% armor)
    gateState: new Uint8Array(MAX_ENTITIES),
    // For Walls (UnitType 11) & Gates (UnitType 32): 0 = Humans Stone, 1 = Orcs Palisade, 2 = Undead Bone, 3 = NightElves Root
    style: new Uint8Array(MAX_ENTITIES),
    // Connection bitmask for auto-tiling walls (North=1, East=2, South=4, West=8)
    connections: new Uint8Array(MAX_ENTITIES)
};

// --- Naval Warfare & Amphibious Combat ---
export const NavalCombatState = {
    isShip: new Uint8Array(MAX_ENTITIES), // 1 = naval ship
    shipTier: new Uint8Array(MAX_ENTITIES), // 1 = Scout Skiff, 2 = War Galleon, 3 = Landing Galleon, 4 = Bombard Galleass, 5 = Flagship
    flagshipFaction: new Uint8Array(MAX_ENTITIES), // 0=Humans Ironclad, 1=Orcs Juggernaut, 2=Undead GhostFrigate, 3=NightElves StarBarge
    sailIntegrity: new Float32Array(MAX_ENTITIES).fill(100.0), // 0% to 100% (impacts speed)
    broadsidePortCd: new Float32Array(MAX_ENTITIES), // Left broadside reload timer
    broadsideStarboardCd: new Float32Array(MAX_ENTITIES), // Right broadside reload timer
    chainShotCd: new Float32Array(MAX_ENTITIES), // Chain shot cooldown
    grappleTarget: new Int32Array(MAX_ENTITIES).fill(-1), // ID of tethered enemy ship (-1 = none)
    grappleTimer: new Float32Array(MAX_ENTITIES), // Duration of tether
    boardingDamageTimer: new Float32Array(MAX_ENTITIES),
    broadsideCooldown: new Float32Array(MAX_ENTITIES),
    shoreBombardCooldown: new Float32Array(MAX_ENTITIES),
    mineCooldown: new Float32Array(MAX_ENTITIES),
    flagshipAbilityCd: new Float32Array(MAX_ENTITIES),
    isSubmerged: new Uint8Array(MAX_ENTITIES), // 1 = submerged underwater
    sonarActive: new Uint8Array(MAX_ENTITIES), // 1 = sonar radar ping active
    sonarTimer: new Float32Array(MAX_ENTITIES),
    landingPending: new Uint8Array(MAX_ENTITIES), // 1 = moving to beachhead
    landingTargetX: new Float32Array(MAX_ENTITIES),
    landingTargetY: new Float32Array(MAX_ENTITIES),
    isMaelstromTrapped: new Uint8Array(MAX_ENTITIES),
    salvagedShipwrecks: new Uint8Array(MAX_ENTITIES),
    drydockHealTimer: new Float32Array(MAX_ENTITIES)
};

// --- Neutral Mercenary Camps & Capturable Outposts ---
export const OutpostState = {
    controllingFaction: new Int32Array(MAX_ENTITIES).fill(3), // 3 = Neutral, 0 = Player, 1 = Enemy AI
    captureProgress: new Float32Array(MAX_ENTITIES), // 0 to 8.0 seconds
    capturingFaction: new Int32Array(MAX_ENTITIES).fill(-1), // -1 = None, 0 = Player, 1 = Enemy AI
    incomeTimer: new Float32Array(MAX_ENTITIES) // 1.0s interval for resource generation
};

export const MercenaryStock = {
    nagaStock: new Int8Array(MAX_ENTITIES).fill(2),
    ogreStock: new Int8Array(MAX_ENTITIES).fill(2),
    sapperStock: new Int8Array(MAX_ENTITIES).fill(3),
    shredderStock: new Int8Array(MAX_ENTITIES).fill(1),
    replenishTimer: new Float32Array(MAX_ENTITIES)
};

// --- Marketplaces & Trade Caravans ---
export const TradeCaravanState = {
    homeX: new Float32Array(MAX_ENTITIES),
    homeY: new Float32Array(MAX_ENTITIES),
    targetX: new Float32Array(MAX_ENTITIES),
    targetY: new Float32Array(MAX_ENTITIES),
    headingToTarget: new Uint8Array(MAX_ENTITIES), // 1 = outbound to target, 0 = returning home
    cargoValue: new Float32Array(MAX_ENTITIES),
    tripDistance: new Float32Array(MAX_ENTITIES),
    hasRoute: new Uint8Array(MAX_ENTITIES),
    caravanTier: new Uint8Array(MAX_ENTITIES), // 1 = Pack Mule, 2 = Armored Carriage, 3 = Heavy Steam Wagon
    homeMarketId: new Int32Array(MAX_ENTITIES).fill(-1),
    targetMarketId: new Int32Array(MAX_ENTITIES).fill(-1),
    turretCooldown: new Float32Array(MAX_ENTITIES),
    plunderValue: new Float32Array(MAX_ENTITIES)
};

// --- Hero Runeforging & Elemental Sockets ---
export const HeroRunes = {
    weaponRune: new Uint8Array(MAX_ENTITIES), // 0=None, 1=Fire, 2=Frost, 3=Storm, 4=Void, 5=Earth
    armorRune: new Uint8Array(MAX_ENTITIES)   // 0=None, 1=Fire, 2=Frost, 3=Storm, 4=Void, 5=Earth
};

// --- Hero Pet Companions & Mount System ---
export const PetCompanionState = {
    bondedHeroId: new Int32Array(MAX_ENTITIES).fill(-1),
    petType: new Uint8Array(MAX_ENTITIES), // 1=Wolf, 2=Bear, 3=Hawk, 4=Panther
    isMounted: new Uint8Array(MAX_ENTITIES), // 0=unmounted, 1=mounted
    mountShieldHp: new Float32Array(MAX_ENTITIES),
    abilityCooldown: new Float32Array(MAX_ENTITIES)
};

// --- Tactical Stealth, Ambush & Sentry Ward State ---
export const StealthState = {
    isStealthed: new Uint8Array(MAX_ENTITIES),
    stealthFadeTimer: new Float32Array(MAX_ENTITIES),
    isDetected: new Uint8Array(MAX_ENTITIES),
    isAmbushReady: new Uint8Array(MAX_ENTITIES),
    wardTimer: new Float32Array(MAX_ENTITIES)
};

// --- Ancient Obelisks & Global Divine Invocations ---
export const ObeliskState = {
    obeliskType: new Uint8Array(MAX_ENTITIES), // 1=Solar, 2=Lunar, 3=Storm, 4=Aegis
    controllingFaction: new Uint8Array(MAX_ENTITIES).fill(2), // 0=Player, 1=AI, 2=Neutral
    channelProgress: new Float32Array(MAX_ENTITIES), // 0 to 10.0s
    channelingFaction: new Uint8Array(MAX_ENTITIES).fill(2), // 0=Player, 1=AI, 2=Neutral, 255=Contested
    chargeTimer: new Float32Array(MAX_ENTITIES), // 0 to 90.0s
    isReady: new Uint8Array(MAX_ENTITIES), // 1=Ready to cast
    activeMiracleTimer: new Float32Array(MAX_ENTITIES), // Duration remaining
    miracleTargetX: new Float32Array(MAX_ENTITIES),
    miracleTargetY: new Float32Array(MAX_ENTITIES)
};

// --- Faction Relic Vault & World Boss Mythic Artifacts ---
export const RelicVaultState = {
    pedestal1: new Uint8Array(MAX_ENTITIES), // 0=None, 1=Titan's Heart, 2=Broodmother's Eye, 3=Leviathan's Trident, 4=Phoenix Ash Core
    pedestal2: new Uint8Array(MAX_ENTITIES),
    pedestal3: new Uint8Array(MAX_ENTITIES),
    activeCd1: new Float32Array(MAX_ENTITIES),
    activeCd2: new Float32Array(MAX_ENTITIES),
    activeCd3: new Float32Array(MAX_ENTITIES),
    activeBuffTimer1: new Float32Array(MAX_ENTITIES),
    activeBuffTimer2: new Float32Array(MAX_ENTITIES),
    activeBuffTimer3: new Float32Array(MAX_ENTITIES)
};

// --- Dual-Layer Map (Surface vs Underdark) & Cave Portals ---
export const UnitLayer = new Uint8Array(MAX_ENTITIES); // 0=Surface, 1=Underdark

export const UnderdarkPortalState = {
    targetX: new Float32Array(MAX_ENTITIES),
    targetY: new Float32Array(MAX_ENTITIES),
    targetLayer: new Uint8Array(MAX_ENTITIES), // 0=Surface, 1=Underdark
    transitCooldown: new Float32Array(MAX_ENTITIES),
    linkedPortalId: new Int32Array(MAX_ENTITIES).fill(-1)
};

// --- Divine Pantheon & Mythic Avatar Manifestations ---
export const AvatarState = {
    durationRemaining: new Float32Array(MAX_ENTITIES), // 90.0s to 0s
    auraTimer: new Float32Array(MAX_ENTITIES),
    avatarType: new Uint8Array(MAX_ENTITIES) // 1=Archangel, 2=BloodGod, 3=FrostHarbinger, 4=AvatarOfElune
};

// --- Destructible Terrain Physics & Siege Towers ---
export const SiegeTowerState = {
    isDocked: new Uint8Array(MAX_ENTITIES), // 0=Mobile, 1=Docked onto wall
    dockedWallId: new Int32Array(MAX_ENTITIES).fill(-1),
    passengers: Array.from({ length: MAX_ENTITIES }, () => [] as number[])
};

export const DestructibleTerrainState = {
    isCollapsed: new Uint8Array(MAX_ENTITIES), // 0=Intact, 1=Collapsed/Demolished
    repairProgress: new Float32Array(MAX_ENTITIES), // 0 to 10.0s
    originalX: new Float32Array(MAX_ENTITIES),
    originalY: new Float32Array(MAX_ENTITIES)
};

export const AerialState = {
    altitude: new Float32Array(MAX_ENTITIES),
    isBombingRun: new Uint8Array(MAX_ENTITIES),
    bombRunStartX: new Float32Array(MAX_ENTITIES),
    bombRunStartY: new Float32Array(MAX_ENTITIES),
    bombRunTargetX: new Float32Array(MAX_ENTITIES),
    bombRunTargetY: new Float32Array(MAX_ENTITIES),
    bombsRemaining: new Uint8Array(MAX_ENTITIES),
    bombDropTimer: new Float32Array(MAX_ENTITIES),
    paratrooperCooldown: new Float32Array(MAX_ENTITIES),
    broadsideCooldown: new Float32Array(MAX_ENTITIES)
};

export const Flying = new Uint8Array(MAX_ENTITIES);

export interface FlakCloudData {
    x: number;
    y: number;
    life: number;
    maxLife: number;
    radius: number;
    faction: number;
}

export const ActiveFlakClouds: FlakCloudData[] = [];

// --- Dynamic Day/Night Cycle, Celestial Events & 4 Seasons ---
export type SeasonType = 'Spring' | 'Summer' | 'Autumn' | 'Winter';
export type CelestialEventType = 'None' | 'BloodMoon' | 'SolarEclipse' | 'LunarConjunction';

export interface CelestialStateData {
    timeOfDay: number; // 0 to 240.0s (0..120 = Day, 120..240 = Night)
    dayCount: number;
    isDay: boolean;
    currentSeason: SeasonType;
    seasonTimer: number; // 180s per season
    currentEvent: CelestialEventType;
    eventTimer: number;
    isRiverFrozen: boolean;
    ambientColor: number;
    ambientAlpha: number;
}

export const GlobalCelestialState: CelestialStateData = {
    timeOfDay: 30, // Start in morning
    dayCount: 1,
    isDay: true,
    currentSeason: 'Spring',
    seasonTimer: 180,
    currentEvent: 'None',
    eventTimer: 0,
    isRiverFrozen: false,
    ambientColor: 0xffffff,
    ambientAlpha: 0.0
};

// --- Subterranean Excavation & Seismic Fissures ---
export const TunnelBorerState = {
    isBurrowed: new Uint8Array(MAX_ENTITIES),
    grinderTimer: new Float32Array(MAX_ENTITIES),
    tubeCooldown: new Float32Array(MAX_ENTITIES)
};

export const TransitTubeGarrison: number[][] = Array.from({ length: MAX_ENTITIES }, () => []);

export const EarthShakerState = {
    fissureCooldown: new Float32Array(MAX_ENTITIES)
};

export interface SeismicFissureData {
    x: number;
    y: number;
    life: number;
    maxLife: number;
    radius: number;
    angle: number;
}

export const ActiveSeismicFissures: SeismicFissureData[] = [];

// --- Espionage, Infiltration & Sabotage ---
export const EspionageState = {
    isDisguised: new Uint8Array(MAX_ENTITIES), // 1 = disguised as enemy worker
    disguiseFaction: new Uint8Array(MAX_ENTITIES), // Target faction disguise
    isUnmasked: new Uint8Array(MAX_ENTITIES), // 1 = revealed by True Sight
    goldSiphonCooldown: new Float32Array(MAX_ENTITIES),
    poisonWellCooldown: new Float32Array(MAX_ENTITIES),
    satchelCooldown: new Float32Array(MAX_ENTITIES),
    sabotageQueueCooldown: new Float32Array(MAX_ENTITIES),
    briberyCooldown: new Float32Array(MAX_ENTITIES)
};

export interface SatchelChargeData {
    id: number;
    targetEntity: number;
    x: number;
    y: number;
    timer: number;
    maxTimer: number;
    faction: number;
    damage: number;
    radius: number;
    isBeingDefused: boolean;
    defuseProgress: number; // 0..2.5s
}

export const ActiveSatchelCharges: SatchelChargeData[] = [];

export interface PoisonedBuildingData {
    entityId: number;
    timer: number; // 25s duration
    faction: number; // who poisoned it
    dps: number;
}

export const PoisonedBuildings: PoisonedBuildingData[] = [];

export interface EspionageTechState {
    deepCover: boolean;
    shrapnelSatchels: boolean;
    nightshadeToxins: boolean;
    spyNetwork: boolean;
}

export const GlobalEspionageTech: { player: EspionageTechState, ai: EspionageTechState } = {
    player: { deepCover: false, shrapnelSatchels: false, nightshadeToxins: false, spyNetwork: false },
    ai: { deepCover: false, shrapnelSatchels: false, nightshadeToxins: false, spyNetwork: false }
};

// --- Minor City-States, Vassalage & Diplomacy ---
export interface CityStateData {
    id: number;
    type: 'centaur' | 'goblin' | 'troll';
    name: string;
    playerInfluence: number; // 0..100
    aiInfluence: number;     // 0..100
    suzerain: number;        // -1 = None, 0 = Player, 1 = Enemy AI
    isPuppet: boolean;       // Forced subjugation via military siege
    isRazed: boolean;        // Settlement demolished for loot
    callToArmsCooldown: number; // 60s cooldown
    tradeTributeTimer: number;  // 45s resource delivery cycle
    questTargetCampId: number;  // ID of nearby monster camp to slay
    questRewardClaimed: boolean;
    x: number;
    y: number;
}

export const CityStates: CityStateData[] = [];

export interface MajorDiplomacyData {
    napTimer: number;            // 0..120s (Active Non-Aggression Pact)
    napCooldown: number;         // 60s between proposals
    tributeDemanded: number;     // Gold demanded by AI (0 if none)
    tributeDemandTimer: number;  // 30s deadline to pay before invasion
    aiRelation: number;          // -100 (Bitter War) to +100 (Allied)
    isDishonored: boolean;       // True if player broke NAP early
}

export const MajorDiplomacy: MajorDiplomacyData = {
    napTimer: 0,
    napCooldown: 0,
    tributeDemanded: 0,
    tributeDemandTimer: 0,
    aiRelation: -50,
    isDishonored: false
};

export interface CallToArmsSquad {
    id: number;
    faction: number;
    unitIds: number[];
    targetX: number;
    targetY: number;
    timer: number;
}

export const ActiveCallToArmsSquads: CallToArmsSquad[] = [];

export const Squad = new Int8Array(MAX_ENTITIES).fill(-1);
export const SquadTargetX = new Float32Array(20);
export const SquadTargetY = new Float32Array(20);
export const FormationOffsetX = new Float32Array(MAX_ENTITIES);
export const FormationOffsetY = new Float32Array(MAX_ENTITIES);

export const Selected = new Uint8Array(MAX_ENTITIES);
export const UnitStance = new Uint8Array(MAX_ENTITIES);
export const Patrol = {
    active: new Uint8Array(MAX_ENTITIES),
    startX: new Float32Array(MAX_ENTITIES),
    startY: new Float32Array(MAX_ENTITIES),
    targetX: new Float32Array(MAX_ENTITIES),
    targetY: new Float32Array(MAX_ENTITIES),
    movingToTarget: new Uint8Array(MAX_ENTITIES)
};
export const HealAuraCooldown = new Float32Array(MAX_ENTITIES);
export const HitFlashTimer = new Float32Array(MAX_ENTITIES);
export const ProjectileOwner = new Int32Array(MAX_ENTITIES).fill(-1);
export const VeterancyState = {
    kills: new Uint16Array(MAX_ENTITIES),
    rank: new Uint8Array(MAX_ENTITIES),
    xp: new Uint16Array(MAX_ENTITIES),
};
export const BuffTimer = new Float32Array(MAX_ENTITIES);
export const BuffType = new Uint8Array(MAX_ENTITIES); // 0=None, 1=ShieldWall, 2=Frenzy, 3=Bloodlust, 4=Stunned
export const AbilityCooldown = new Float32Array(MAX_ENTITIES);

export const HeroCooldowns = {
    battleCry: new Float32Array(MAX_ENTITIES),
    meteor: new Float32Array(MAX_ENTITIES),
    meteorSwarm: new Float32Array(MAX_ENTITIES),
    reinforce: new Float32Array(MAX_ENTITIES),
    deathCoil: new Float32Array(MAX_ENTITIES),
    raiseGiantZombie: new Float32Array(MAX_ENTITIES),
    darkMending: new Float32Array(MAX_ENTITIES),
    heal: new Float32Array(MAX_ENTITIES),
    smite: new Float32Array(MAX_ENTITIES),
    resurrection: new Float32Array(MAX_ENTITIES),
    fireball: new Float32Array(MAX_ENTITIES),
    blizzard: new Float32Array(MAX_ENTITIES),
    massTeleport: new Float32Array(MAX_ENTITIES),
    chainLightning: new Float32Array(MAX_ENTITIES),
    feralSpirit: new Float32Array(MAX_ENTITIES),
    earthquake: new Float32Array(MAX_ENTITIES),
    animateDead: new Float32Array(MAX_ENTITIES),
    deathPact: new Float32Array(MAX_ENTITIES),
    frostNova: new Float32Array(MAX_ENTITIES),
    frostArmor: new Float32Array(MAX_ENTITIES),
    deathAndDecay: new Float32Array(MAX_ENTITIES),
    darkRitual: new Float32Array(MAX_ENTITIES),
    overgrowth: new Float32Array(MAX_ENTITIES),
    entanglingRoots: new Float32Array(MAX_ENTITIES),
    starfall: new Float32Array(MAX_ENTITIES),
    breathOfFire: new Float32Array(MAX_ENTITIES),
    drunkenHaze: new Float32Array(MAX_ENTITIES),
    stormEarthFire: new Float32Array(MAX_ENTITIES),
    blackArrow: new Float32Array(MAX_ENTITIES),
    silence: new Float32Array(MAX_ENTITIES),
    lifeDrain: new Float32Array(MAX_ENTITIES),
    charm: new Float32Array(MAX_ENTITIES)
};

// --- Hero RPG Progression & Mythic Ascension ---
export const HeroProgression = {
    level: new Uint8Array(MAX_ENTITIES),
    xp: new Uint32Array(MAX_ENTITIES),
    maxXp: new Uint32Array(MAX_ENTITIES),
    skillPoints: new Uint8Array(MAX_ENTITIES),
    // 4 skills per hero: skill1, skill2, skill3 (ranks 0-3), ultimate (rank 0-1)
    skill1Rank: new Uint8Array(MAX_ENTITIES),
    skill2Rank: new Uint8Array(MAX_ENTITIES),
    skill3Rank: new Uint8Array(MAX_ENTITIES),
    ultimateRank: new Uint8Array(MAX_ENTITIES),
    ascendancyPath: new Uint8Array(MAX_ENTITIES), // 0=None, 1=Path A, 2=Path B
    bonusDamage: new Int16Array(MAX_ENTITIES),
    bonusArmor: new Int16Array(MAX_ENTITIES),
    bonusHp: new Int16Array(MAX_ENTITIES),
    bonusSpeed: new Int16Array(MAX_ENTITIES),
    // 3-Branch Talent Specializations (1=Martial DPS, 2=Bastion Tank/Support, 3=Ascendant Morph)
    branch1Points: new Uint8Array(MAX_ENTITIES),
    branch2Points: new Uint8Array(MAX_ENTITIES),
    branch3Points: new Uint8Array(MAX_ENTITIES),
    talentBitmask: new Uint32Array(MAX_ENTITIES),
    // 3-Socket Relic Gem System (0=None, 1=Ruby Fire, 2=Sapphire Ice, 3=Topaz Storm, 4=Emerald Life, 5=Amethyst Void)
    weaponGem: new Uint8Array(MAX_ENTITIES),
    armorGem: new Uint8Array(MAX_ENTITIES),
    accessoryGem: new Uint8Array(MAX_ENTITIES),
    activeSetBonus: new Uint8Array(MAX_ENTITIES), // 1=Fire2, 2=Fire3, 3=Ice2, 4=Ice3, 5=Storm2, 6=Storm3, 7=Life2, 8=Life3, 9=Void2, 10=Void3, 11=PlasmaHybrid
    // Talent Shield Barrier & Periodic Auras
    barrierHp: new Float32Array(MAX_ENTITIES),
    barrierTimer: new Float32Array(MAX_ENTITIES),
    talentAuraTimer: new Float32Array(MAX_ENTITIES),
    // Mythic Ascension & Demigod Form
    isMythicAscended: new Uint8Array(MAX_ENTITIES), // 1 = Ascended Demigod
    ascensionEmpowerment: new Uint8Array(MAX_ENTITIES), // 1 = 5th Ultimate Mastery Active
    ascensionTrialTimer: new Float32Array(MAX_ENTITIES)
};

// --- 6-Slot Hero Inventory ---
export interface InventorySlot {
    itemId: string;
    charges: number;
    cooldownTimer: number;
}
export const HeroInventory: Map<number, (InventorySlot | null)[]> = new Map();

// --- In-World Ground Item Drops ---
export interface GroundItem {
    id: number;
    itemId: string;
    x: number;
    y: number;
    life: number;
    maxLife: number;
    bounceOffset: number;
}
export const GroundItems: GroundItem[] = [];

// --- Epic Multi-Phase World Bosses & Raid Encounters ---
export const WorldBossState = {
    isWorldBoss: new Uint8Array(MAX_ENTITIES), // 1 = World Boss
    phase: new Uint8Array(MAX_ENTITIES), // 1, 2, 3
    transitionTimer: new Float32Array(MAX_ENTITIES),
    abilityCooldown: new Float32Array(MAX_ENTITIES),
    telegraphType: new Uint8Array(MAX_ENTITIES), // 0: none, 1: breath, 2: meteor/whirlpool, 3: void rift
    telegraphTimer: new Float32Array(MAX_ENTITIES),
    telegraphX: new Float32Array(MAX_ENTITIES),
    telegraphY: new Float32Array(MAX_ENTITIES),
    telegraphRadius: new Float32Array(MAX_ENTITIES),
    isEnraged: new Uint8Array(MAX_ENTITIES)
};

export interface HazardAuraData {
    x: number;
    y: number;
    radius: number;
    dps: number;
    life: number;
    maxLife: number;
    type: 'magma' | 'whirlpool' | 'void_rift';
}
export const ActiveHazardAuras: HazardAuraData[] = [];

export interface WorldBossSlayerBuffData {
    playerSlayerTimer: number; // 180s duration (+10% move speed, +15% XP)
    aiSlayerTimer: number;
}
export const WorldBossSlayerBuff: WorldBossSlayerBuffData = {
    playerSlayerTimer: 0,
    aiSlayerTimer: 0
};

// --- Neutral Creep & Creep Camps ---
export const NeutralCreep = {
    isCreep: new Uint8Array(MAX_ENTITIES),
    campId: new Int16Array(MAX_ENTITIES).fill(-1),
    spawnX: new Float32Array(MAX_ENTITIES),
    spawnY: new Float32Array(MAX_ENTITIES),
    campTier: new Uint8Array(MAX_ENTITIES), // 1=Green, 2=Orange, 3=Red Boss
    isSleeping: new Uint8Array(MAX_ENTITIES),
    leashTimer: new Float32Array(MAX_ENTITIES)
};

// --- Smart Autocast & Tactical Combat Micro ---
export const AutoCastAbility = {
    HolyLight: 1 << 0,
    Smite: 1 << 1,
    Fireball: 1 << 2,
    Blizzard: 1 << 3,
    ChainLightning: 1 << 4,
    FeralSpirit: 1 << 5,
    DeathCoil: 1 << 6,
    DeathPact: 1 << 7,
    FrostNova: 1 << 8,
    FrostArmor: 1 << 9,
    Roots: 1 << 10,
    Overgrowth: 1 << 11,
    BreathOfFire: 1 << 12,
    DrunkenHaze: 1 << 13,
    BlackArrow: 1 << 14,
    Silence: 1 << 15,
    Heal: 1 << 16,
    RaiseDead: 1 << 17,
    Bloodlust: 1 << 18,
    BattleCry: 1 << 19,
    Meteor: 1 << 20
};

export const AutoCastState = {
    flags: new Uint32Array(MAX_ENTITIES)
};

export const TacticalMicroState = {
    fallbackTimer: new Float32Array(MAX_ENTITIES),
    kiteTimer: new Float32Array(MAX_ENTITIES),
    kiteDirX: new Float32Array(MAX_ENTITIES),
    kiteDirY: new Float32Array(MAX_ENTITIES),
    lastTacticalDecision: new Float32Array(MAX_ENTITIES),
    targetEntity: new Int32Array(MAX_ENTITIES).fill(-1)
};

export const Masks = new Uint16Array(MAX_ENTITIES);

export const Particle = {
    life: new Float32Array(MAX_ENTITIES),
    maxLife: new Float32Array(MAX_ENTITIES),
    color: new Uint32Array(MAX_ENTITIES),
    size: new Float32Array(MAX_ENTITIES)
};

export const CommanderState = {
    archetype: new Uint8Array(4), // 0=Ironforge (Marshal), 1=Valerius (Hierarch), 2=Zul'gara (Broodmother), 3=Gazlowe (Engineer)
    level: new Uint8Array(4), // 1-15
    xp: new Uint32Array(4),
    energy: new Float32Array(4), // 0-200
    maxEnergy: new Float32Array(4), // 200
    energyRegen: new Float32Array(4), // +0.75/s base
    mastery1: new Uint8Array(4), // Potency (0-30%)
    mastery2: new Uint8Array(4), // Energy Boost (0-30%)
    mastery3: new Uint8Array(4), // Macro Speed (0-30%)
    cd1: new Float32Array(4),
    cd2: new Float32Array(4),
    cd3: new Float32Array(4),
    cd4: new Float32Array(4)
};

export const DynasticAgeState = {
    currentAge: new Uint8Array(4), // 1=Dark/Archaic, 2=Feudal, 3=Castle, 4=Imperial
    ageUpInProgress: new Uint8Array(4),
    ageUpProgress: new Float32Array(4), // 0 to 100
    landmarkChoice1: new Uint16Array(4), // Landmark chosen for Age II
    landmarkChoice2: new Uint16Array(4), // Landmark chosen for Age III
    landmarkChoice3: new Uint16Array(4), // Landmark chosen for Age IV
    wonderEntityId: new Int32Array(4),
    wonderVictoryTimer: new Float32Array(4), // 600s down to 0
    sacredSitesHeld: new Uint8Array(4),
    sacredSiteVictoryTimer: new Float32Array(4) // 600s down to 0
};

export const SacredSiteState = {
    x: new Float32Array(3),
    y: new Float32Array(3),
    controllingFaction: new Int8Array(3).fill(-1), // -1 = Neutral, 0-3 = Faction
    captureProgress: new Float32Array(3), // 0 to 15s
    capturingFaction: new Int8Array(3).fill(-1) // -1 or 0-3
};

export const MoraleState = {
    // Defaults live in the declaration: createEntity restores every column to its
    // load-time value (componentColumns.ts), so a 0 here would spawn units routing.
    morale: new Float32Array(MAX_ENTITIES).fill(100), // 0-100
    maxMorale: new Float32Array(MAX_ENTITIES).fill(100),
    isRouting: new Uint8Array(MAX_ENTITIES), // 0 or 1
    isShattered: new Uint8Array(MAX_ENTITIES), // 0 or 1
    routTimer: new Float32Array(MAX_ENTITIES), // seconds left routing
    facingAngle: new Float32Array(MAX_ENTITIES), // radians facing
    formationType: new Uint8Array(MAX_ENTITIES), // 0=Standard, 1=Wedge, 2=ShieldWall, 3=Phalanx, 4=Skirmish, 5=Square
    unbreakableTimer: new Float32Array(MAX_ENTITIES) // Hold line timer
};

export const OfficerCooldowns = {
    rallyHornCd: new Float32Array(4), // Faction 0-3 (30s)
    fearRoarCd: new Float32Array(4), // Faction 0-3 (45s)
    holdLineCd: new Float32Array(4) // Faction 0-3 (40s)
};

export const TowerDefenseState = {
    isTDMode: false,
    lives: 20,
    maxLives: 20,
    currentWave: 0,
    maxWaves: 30,
    waveTimer: 25.0,
    waveState: 'waiting' as 'waiting' | 'spawning' | 'active' | 'victory' | 'defeat',
    creepsRemainingInWave: 0,
    totalCreepsSpawned: 0,
    score: 0,
    spawnPointX: 100,
    spawnPointY: 100,
    targetPointX: 900,
    targetPointY: 900
};

export const TowerElementalData = {
    element: new Uint8Array(MAX_ENTITIES), // 0=None, 1=Fire, 2=Frost, 3=Shock, 4=Earth, 5=Inferno, 6=Blizzard, 7=Tesla, 8=Volcano, 9=CryoVenom, 10=Plasma, 11=Singularity
    tier: new Uint8Array(MAX_ENTITIES), // 1, 2, 3
    kills: new Uint32Array(MAX_ENTITIES),
    damageDealt: new Float32Array(MAX_ENTITIES)
};

export const SuperweaponState = {
    structureEntityId: new Int32Array(4).fill(-1), // Faction 0-3
    superweaponType: new Uint8Array(4), // 222=IonCannon, 223=IronCurtain, 224=Chronosphere, 225=VoidRift
    chargeTimer: new Float32Array(4), // 300s countdown
    maxChargeTime: new Float32Array(4).fill(300.0), // 5 minutes
    isReady: new Uint8Array(4), // 0 or 1
    ironCurtainTimer: new Float32Array(MAX_ENTITIES) // Invulnerability duration
};

export interface CrystalPatch {
    x: number;
    y: number;
    amount: number;
    maxAmount: number;
    growthTimer: number;
}

export const AetheriumCrystalState = {
    crystalPatches: [] as CrystalPatch[]
};

export const TacticalCoverState = {
    coverType: new Uint8Array(MAX_ENTITIES), // 0=None, 1=Light (Yellow), 2=Heavy (Green), 3=Crater (Blue), 4=Exposed (Red)
    coverAngle: new Float32Array(MAX_ENTITIES), // Angle of cover obstacle relative to unit
    suppression: new Float32Array(MAX_ENTITIES), // 0.0 to 100.0
    isSuppressed: new Uint8Array(MAX_ENTITIES), // 1 if >= 50
    isPinned: new Uint8Array(MAX_ENTITIES), // 1 if === 100
    weaponKitType: new Uint8Array(MAX_ENTITIES) // Original unitType of abandoned weapon kit (230, 231, 232)
};

export interface BlastCrater {
    x: number;
    y: number;
    radius: number;
    life: number;
}

export const ActiveCraters = {
    craters: [] as BlastCrater[]
};

export interface SmokeScreen {
    x: number;
    y: number;
    radius: number;
    duration: number;
}

export const ActiveSmokeScreens = {
    smokeScreens: [] as SmokeScreen[]
};

export const ActiveEntities = {
    dense: new Int32Array(MAX_ENTITIES),
    indices: new Int32Array(MAX_ENTITIES).fill(-1),
    count: 0,
    add(id: number): void {
        if (id < 0 || id >= MAX_ENTITIES || this.indices[id] !== -1) return;
        const idx = this.count;
        this.dense[idx] = id;
        this.indices[id] = idx;
        this.count = idx + 1;
    },
    remove(id: number): void {
        if (id < 0 || id >= MAX_ENTITIES) return;
        const idx = this.indices[id];
        if (idx === -1) return;
        const lastIdx = this.count - 1;
        const lastId = this.dense[lastIdx];
        this.dense[idx] = lastId;
        this.indices[lastId] = idx;
        this.indices[id] = -1;
        this.count = lastIdx;
    }
};

/**
 * Returns a snapshot of currently active entity IDs.
 * Safe to iterate even when the loop body creates or destroys entities (which swap-and-pop ActiveEntities.dense).
 */
export function snapshotActiveEntities(): Int32Array {
    return ActiveEntities.dense.slice(0, ActiveEntities.count);
}

export const RadarState = {
    radarRadius: new Float32Array(MAX_ENTITIES), // 0 or radius (e.g. 650 for Radar Tower 240, 350 for Jammer 241)
    isJammer: new Uint8Array(MAX_ENTITIES), // 1 if Jammer
    sweepAngle: new Float32Array(MAX_ENTITIES), // Sweeping radar beam angle
    satelliteSweepTimer: new Float32Array(MAX_ENTITIES) // Cooldown for satellite scan
};

export interface RadarBlip {
    x: number;
    y: number;
    faction: number;
    unitType: number;
    life: number;
    maxLife: number;
}

export const ActiveRadarBlips = {
    blips: [] as RadarBlip[]
};

export interface SatelliteScan {
    x: number;
    y: number;
    radius: number;
    duration: number;
}

export const ActiveSatelliteScans = {
    scans: [] as SatelliteScan[]
};

export const CastleLifeState = {
    popularity: [75, 75, 75, 75], // 0: Player, 1: AI, 2: Neutral, 3: Ally
    taxRate: [0, 0, 0, 0], // -4 to +8
    rationLevel: [2, 2, 2, 2], // 0: None, 1: Half, 2: Normal, 3: Double, 4: Triple
    aleConsumption: [1, 1, 1, 1], // 0: None, 1: Small, 2: Generous, 3: Drunken
    foodStock: [
        { meat: 40, bread: 60, apples: 50, ale: 30, pitch: 20 },
        { meat: 40, bread: 60, apples: 50, ale: 30, pitch: 20 },
        { meat: 0, bread: 0, apples: 0, ale: 0, pitch: 0 },
        { meat: 0, bread: 0, apples: 0, ale: 0, pitch: 0 }
    ],
    taxTimer: [0, 0, 0, 0],
    migrationTimer: [0, 0, 0, 0],
    speechTimer: [0, 0, 0, 0]
};

export const FortificationTrapState = {
    isMoat: new Uint8Array(MAX_ENTITIES), // UnitType 255
    isDrawbridge: new Uint8Array(MAX_ENTITIES), // UnitType 253
    isDrawbridgeRaised: new Uint8Array(MAX_ENTITIES), // 1 if raised/closed
    isPitchTrap: new Uint8Array(MAX_ENTITIES), // UnitType 254
    boilingOilCd: new Float32Array(MAX_ENTITIES) // UnitType 252
};

export interface PitchInferno {
    x: number;
    y: number;
    radius: number;
    duration: number;
    maxDuration: number;
    damagePerSec: number;
}

export const ActivePitchInfernos = {
    infernos: [] as PitchInferno[]
};

// --- Command & Conquer-Style Base Power Grid & Energy Generators ---
export type PowerGridStatus = 'Normal' | 'Brownout' | 'Blackout';

export const PowerGridState = {
    production: [0, 0, 0, 0], // Faction 0-3 generated MW
    consumption: [0, 0, 0, 0], // Faction 0-3 demanded MW
    batteryCharge: [0, 0, 0, 0], // Stored MW·s
    maxBatteryCapacity: [0, 0, 0, 0], // Total battery bank capacity
    batteryDischargeRate: [0, 0, 0, 0], // Current MW buffered
    status: ['Normal', 'Normal', 'Normal', 'Normal'] as PowerGridStatus[],
    deficitRatio: [0, 0, 0, 0], // deficit / consumption (0.0 to 1.0)
    blackoutAlertTimer: [0, 0, 0, 0] // Cooldown between voice alerts
};

export const GeneratorState = {
    generatorTier: new Uint8Array(MAX_ENTITIES), // 1: T1, 2: T2, 3: T3, 4: Battery Bank
    powerOutput: new Float32Array(MAX_ENTITIES), // e.g. 35, 85, 220
    disabledTimer: new Float32Array(MAX_ENTITIES), // EMP or Sabotage disable timer
    sparkTimer: new Float32Array(MAX_ENTITIES) // Electrical particle spark timer
};

// ==========================================
// 🗺️ WC3-STYLE FOG OF WAR CARTOGRAPHY
// ==========================================

/** Tracks the last-seen position and type of enemy structures for grey-fog ghost rendering */
export const GhostMemory = {
    lastSeenX: new Float32Array(MAX_ENTITIES),
    lastSeenY: new Float32Array(MAX_ENTITIES),
    lastSeenUnitType: new Uint8Array(MAX_ENTITIES),
    lastSeenFaction: new Uint8Array(MAX_ENTITIES),
    hasBeenSeen: new Uint8Array(MAX_ENTITIES), // 1 = ever entered player vision
};

export interface ObserverWard {
    x: number;
    y: number;
    faction: number;
    radius: number;   // 300px
    duration: number; // 180s countdown
    maxDuration: number;
    id: number;       // unique counter for minimap key
}

export const ActiveObserverWards = {
    wards: [] as ObserverWard[],
    nextId: 0,
};

export interface FlareReveal {
    /** Faction whose fog of war the flare lifts. */
    faction: number;
    x: number;
    y: number;
    radius: number;   // 400px
    duration: number; // 10s
}

export const ActiveFlareReveals = {
    flares: [] as FlareReveal[],
};

/** Per-unit Flare Gun cooldown timer (60s) */
export const FlareCooldowns = new Float32Array(MAX_ENTITIES);

export const ComponentMask = {
    Transform: 1 << 0,
    Velocity: 1 << 1,
    Render: 1 << 2,
    Combat: 1 << 3,
    Faction: 1 << 4,
    UnitType: 1 << 5,
    WorkerState: 1 << 6,
    CarryAmount: 1 << 7,
    MineCooldown: 1 << 8,
    Squad: 1 << 9,
    Selected: 1 << 10,
    Particle: 1 << 11,
    HealAura: 1 << 12,
    Hero: 1 << 13,
    UnholyAura: 1 << 14,
    Creep: 1 << 15
};

