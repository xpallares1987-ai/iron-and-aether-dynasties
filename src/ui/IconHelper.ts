import {
    createIcons, Settings, Pause, Play, FastForward, Coins, Users, ShieldAlert,
    Menu, Pickaxe, Sword, Shield, Home, Target, Move, MousePointer2, Mountain,
    Zap, Hammer, Trees, Crown, Megaphone, Flame, Sun, Moon, Heart, Snowflake,
    CloudRain, Wheat, Clock, Skull, Swords, Plus, Sparkles, BookOpen, Compass,
    Footprints, ShoppingBag, Beer, Loader, XCircle, HeartHandshake, VolumeX,
    Crosshair, Lock, Map, Anchor, Wind, LogOut, Axe, Lasso, ShieldHalf, DoorOpen,
    Eye, Trophy, RotateCw, TrendingUp, CloudSun
} from 'lucide';

export const ALL_ICONS = {
    Settings, Pause, Play, FastForward, Coins, Users, ShieldAlert,
    Menu, Pickaxe, Sword, Shield, Home, Target, Move, MousePointer2, Mountain,
    Zap, Hammer, Trees, Crown, Megaphone, Flame, Sun, Moon, Heart, Snowflake,
    CloudRain, Wheat, Clock, Skull, Swords, Plus, Sparkles, BookOpen, Compass,
    Footprints, ShoppingBag, Beer, Loader, XCircle, HeartHandshake, VolumeX,
    Crosshair, Lock, Map, Anchor, Wind, LogOut, Axe, Lasso, ShieldHalf, DoorOpen,
    Eye, Trophy, RotateCw, TrendingUp, CloudSun
};

export function refreshIcons(root?: HTMLElement) {
    createIcons({
        icons: ALL_ICONS,
        nameAttr: 'data-lucide',
        ...(root ? { root } : {})
    });
}
