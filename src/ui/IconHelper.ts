import {
    createIcons, Settings, Pause, Play, FastForward, Coins, Users, ShieldAlert,
    Menu, Pickaxe, Sword, Shield, Home, Target, Move, MousePointer2, Mountain,
    Zap, Hammer, Trees, Crown, Megaphone, Flame, Sun, Moon, Heart, Snowflake,
    CloudRain, Wheat, Clock, Skull, Swords, Plus, Sparkles, BookOpen, Compass,
    Footprints, ShoppingBag, Beer, Loader, XCircle, HeartHandshake, Volume2, VolumeX,
    Crosshair, Lock, Map, Anchor, Wind, LogOut, Axe, Lasso, ShieldHalf, DoorOpen,
    Eye, Trophy, Award, RotateCw, TrendingUp, CloudSun,
    Activity, Bone, Bug, Cloud, CloudFog, Cpu, Cross, Dog, DoorClosed, Download, Droplet,
    EyeOff, Factory, Feather, FlaskRound, Gem, Ghost, GitBranch, Hourglass, Link, Microchip,
    PawPrint, Radio, RotateCcw, Route, Satellite, Sliders, Sprout, Square, Star,
    TreePine, Truck, User, Wrench, Search, X, Check, ScrollText,
    Bookmark, BookmarkCheck, Trash2,
    AlertTriangle, BatteryCharging, Castle, ChevronDown, ChevronUp, Landmark, LockOpen,
    Radar, Ship, Layers, Bomb
} from 'lucide';

/**
 * Every lucide icon referenced by `data-lucide` markup or command-card `icon:` names.
 * createIcons only replaces names present here; anything missing logs
 * "icon name was not found" and renders blank.
 */
export const ALL_ICONS = {
    Settings, Pause, Play, FastForward, Coins, Users, ShieldAlert,
    Menu, Pickaxe, Sword, Shield, Home, Target, Move, MousePointer2, Mountain,
    Zap, Hammer, Trees, Crown, Megaphone, Flame, Sun, Moon, Heart, Snowflake,
    CloudRain, Wheat, Clock, Skull, Swords, Plus, Sparkles, BookOpen, Compass,
    Footprints, ShoppingBag, Beer, Loader, XCircle, HeartHandshake, Volume2, VolumeX,
    Crosshair, Lock, Map, Anchor, Wind, LogOut, Axe, Lasso, ShieldHalf, DoorOpen,
    Eye, Trophy, Award, RotateCw, TrendingUp, CloudSun,
    Activity, Bone, Bug, Cloud, CloudFog, Cpu, Cross, Dog, DoorClosed, Download, Droplet,
    EyeOff, Factory, Feather, FlaskRound, Gem, Ghost, GitBranch, Hourglass, Link, Microchip,
    PawPrint, Radio, RotateCcw, Route, Satellite, Sliders, Sprout, Square, Star,
    TreePine, Truck, User, Wrench, Search, X, Check, ScrollText,
    Bookmark, BookmarkCheck, Trash2,
    AlertTriangle, BatteryCharging, Castle, ChevronDown, ChevronUp, Landmark, LockOpen,
    Radar, Ship, Layers, Bomb
};

export function refreshIcons(root?: HTMLElement) {
    createIcons({
        icons: ALL_ICONS,
        nameAttr: 'data-lucide',
        ...(root ? { root } : {})
    });
}

/**
 * Safely invokes `refreshIcons` while tolerating headless test DOM mocks
 * that omit `querySelectorAll` or SVG APIs.
 */
export function safeRefreshIcons(root?: HTMLElement): void {
    try {
        if (typeof document !== 'undefined' && (!root || typeof root.querySelectorAll === 'function')) {
            refreshIcons(root);
        }
    } catch {
        // Headless unit test DOM mock without SVG support
    }
}
