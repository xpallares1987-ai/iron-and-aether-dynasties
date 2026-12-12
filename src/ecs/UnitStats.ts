export const getUnitSpeed = (type: number): number => {
    switch (type) {
        case 8: return 180; // Cavalry
        case 0: return 100; // Fighter
        case 2: return 100; // Archer
        case 1: return 100; // Worker
        case 15: return 100; // King
        case 6: return 90; // Healer
        case 12: return 90; // Pikeman
        case 19: return 80; // Necromancer
        case 16: return 60; // Skeleton
        case 17: return 60; // SkeletonArcher
        case 13: return 50; // Catapult
        case 18: return 45; // Zombie
        case 20: return 35; // GiantZombie
        case 21: return 110; // Paladin
        case 24: return 130; // Stormwing
        case 25: return 120; // BoneDragon
        case 26: return 50; // BatteringRam
        case 27: return 50; // CarrionCart
        case 47: return 60; // Battleship
        case 48: return 110; // Frigate
        case 49: return 80; // TransportShip
        case 50: return 95; // AirTransport
        default: return 100;
    }
};

import { Combat } from './Components';

export function initCombatTypes(id: number, type: number) {
    let dType = 0; // 0=Normal, 1=Piercing, 2=Magic, 3=Siege, 4=Hero/Chaos
    let aType = 0; // 0=Light, 1=Heavy, 2=Fortified
    
    if ([2, 4, 12, 17, 42, 45, 48, 54, 57, 59, 62, 64, 65, 66, 84, 85, 88].includes(type)) dType = 1;
    else if ([6, 19, 21, 23, 28, 37, 56, 63, 78, 79, 86, 89].includes(type)) dType = 2;
    else if ([13, 14, 22, 26, 27, 44, 47, 55, 58, 61, 67, 77, 90, 91, 92, 94, 168].includes(type)) dType = 3;
    else if ([93].includes(type)) dType = 4;
    
    if ([0, 8, 15, 20, 21, 24, 25, 34, 36, 40, 47, 48, 49, 50, 53, 56, 58, 60, 63, 67, 83, 86, 87, 89, 90, 91, 92, 93, 94].includes(type)) aType = 1;
    else if ([4, 5, 7, 9, 10, 11, 22, 23, 29, 30, 31, 32, 45, 46, 51, 52, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 95, 96, 97, 168, 169].includes(type)) aType = 2;
    
    Combat.damageType[id] = dType;
    Combat.armorType[id] = aType;
}