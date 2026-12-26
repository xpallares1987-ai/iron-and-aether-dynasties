import {
    createIcons, Settings, Pause, Play, FastForward, Coins, Users, ShieldAlert,
    Menu, Pickaxe, Sword, Shield, Home, Target, Move, MousePointer2, Mountain,
    Zap, Hammer, Trees, Crown, Megaphone, Flame, Sun, Moon, Heart, Snowflake,
    CloudRain, Wheat, Clock, Skull, Swords, Plus, Sparkles, BookOpen, Compass,
    Footprints, ShoppingBag, Beer, Loader, XCircle, HeartHandshake, VolumeX,
    Crosshair, Lock, Map, Anchor, Wind, LogOut, Axe, Lasso, ShieldHalf, DoorOpen,
    Eye, Trophy, RotateCw, TrendingUp, CloudSun,
    Activity, Bone, Bug, Cloud, CloudFog, Cpu, Cross, Dog, DoorClosed, Download, Droplet,
    EyeOff, Factory, Feather, FlaskRound, Gem, Ghost, GitBranch, Hourglass, Link, Microchip,
    PawPrint, Radio, RotateCcw, Route, Satellite, Sliders, Sprout, Square, Star,
    TreePine, Truck, User, Wrench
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
    Footprints, ShoppingBag, Beer, Loader, XCircle, HeartHandshake, VolumeX,
    Crosshair, Lock, Map, Anchor, Wind, LogOut, Axe, Lasso, ShieldHalf, DoorOpen,
    Eye, Trophy, RotateCw, TrendingUp, CloudSun,
    Activity, Bone, Bug, Cloud, CloudFog, Cpu, Cross, Dog, DoorClosed, Download, Droplet,
    EyeOff, Factory, Feather, FlaskRound, Gem, Ghost, GitBranch, Hourglass, Link, Microchip,
    PawPrint, Radio, RotateCcw, Route, Satellite, Sliders, Sprout, Square, Star,
    TreePine, Truck, User, Wrench
};

export function refreshIcons(root?: HTMLElement) {
    createIcons({
        icons: ALL_ICONS,
        nameAttr: 'data-lucide',
        ...(root ? { root } : {})
    });
}
