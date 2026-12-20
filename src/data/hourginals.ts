import type { LucideIcon } from 'lucide-react';
import {
  AlignVerticalJustifyCenter, ArrowUpDown, Bomb, Castle, CircleDot, Coins, Crosshair, Dices, Disc,
  Feather, Flame, Footprints, Grid3x3, Hammer, Orbit, PackageOpen, Scissors, Search, SlidersHorizontal,
  Spade, Target, Triangle, TrendingUp, Waypoints, Wind, Zap,
} from 'lucide-react';
import type { GameType } from '../types';

import crashArt from '../assets/images/game_art_crash_1797763244859.jpg';
import minesArt from '../assets/images/game_art_mines_1797763247316.jpg';
import plinkoArt from '../assets/images/game_art_plinko_1797763246458.jpg';

export type HourginalsCategory = 'originals' | 'arcade' | 'instant' | 'cards' | 'table';

export interface HourginalsGame {
  /** Lobby id (matches the Aurum artwork set). */
  id: string;
  name: string;
  category: HourginalsCategory;
  rtp: string;
  maxMultiplier: string;
  tagline: string;
  /** Platform game this opens, or null while the server engine is not built yet ("Coming soon"). */
  appGame: GameType | null;
  icon: LucideIcon;
  image?: string;
}

export const HOURGINALS_CATEGORIES: { id: 'all' | HourginalsCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'originals', label: 'Originals' },
  { id: 'arcade', label: 'Arcade' },
  { id: 'instant', label: 'Instant' },
  { id: 'cards', label: 'Cards' },
  { id: 'table', label: 'Table' },
];

export const HOURGINALS_GAMES: HourginalsGame[] = [
  { id: 'crash', name: 'Crash', category: 'originals', rtp: '99.0%', maxMultiplier: '1,000,000×', tagline: 'Ride the climbing curve and cash out before impact.', appGame: 'originals_crash', icon: TrendingUp, image: crashArt },
  { id: 'mines', name: 'Mines', category: 'originals', rtp: '99.0%', maxMultiplier: '5,148,297×', tagline: 'Uncover cut gems across a 5×5 grid while dodging mines.', appGame: 'originals_mines', icon: Bomb, image: minesArt },
  { id: 'plinko', name: 'Plinko', category: 'originals', rtp: '99.0%', maxMultiplier: '1,000×', tagline: 'Drop brass spheres down 8–16 rows of precision pegs.', appGame: 'originals_plinko', icon: Triangle, image: plinkoArt },
  { id: 'dice', name: 'Dice', category: 'instant', rtp: '99.0%', maxMultiplier: '9,900×', tagline: 'Dial your win chance and roll over or under the marker.', appGame: 'originals_dice', icon: Dices },
  { id: 'limbo', name: 'Limbo', category: 'instant', rtp: '99.0%', maxMultiplier: '1,000,000×', tagline: 'Pick a target multiplier and beat the instant roll.', appGame: 'originals_limbo', icon: Zap },
  { id: 'keno', name: 'Keno', category: 'instant', rtp: '99.0%', maxMultiplier: '1,000×', tagline: 'Select up to ten numbers across four risk profiles.', appGame: 'originals_keno', icon: Grid3x3 },
  { id: 'tower', name: 'Dragon Tower', category: 'originals', rtp: '99.0%', maxMultiplier: '19,486×', tagline: 'Ascend nine guarded tiers to compound your payout.', appGame: 'originals_dragon_tower', icon: Castle },
  { id: 'chicken', name: 'Chicken', category: 'arcade', rtp: '99.0%', maxMultiplier: '1,860×', tagline: 'Hop across traffic lanes and cash out before collision.', appGame: 'originals_chicken', icon: Footprints },
  { id: 'pump', name: 'Pump', category: 'arcade', rtp: '99.0%', maxMultiplier: '1,200×', tagline: 'Inflate the pressure balloon step by step before it bursts.', appGame: 'originals_pump', icon: Wind },
  { id: 'slide', name: 'Slide', category: 'instant', rtp: '99.0%', maxMultiplier: '1,000,000×', tagline: 'Lock your target multiplier as the tape scrolls to rest.', appGame: 'originals_slide', icon: SlidersHorizontal },
  { id: 'hilo', name: 'Hilo', category: 'cards', rtp: '99.0%', maxMultiplier: 'Unlimited', tagline: 'Call higher or lower on every dealt card to build streaks.', appGame: 'originals_hilo', icon: ArrowUpDown },
  { id: 'coinflip', name: 'Flip', category: 'instant', rtp: '99.0%', maxMultiplier: 'Unlimited', tagline: 'Flip the sovereign coin and chain consecutive wins.', appGame: 'originals_flip', icon: Coins },
  { id: 'wheel', name: 'Wheel', category: 'instant', rtp: '99.0%', maxMultiplier: '49.5×', tagline: 'Spin 10–50 calibrated segments across three risk tiers.', appGame: 'originals_wheel', icon: CircleDot },
  { id: 'darts', name: 'Darts', category: 'arcade', rtp: '99.0%', maxMultiplier: '500×', tagline: 'Launch darts across concentric rings for bullseye payouts.', appGame: 'originals_darts', icon: Target },
  { id: 'snakes', name: 'Snakes', category: 'arcade', rtp: '99.0%', maxMultiplier: '1,851×', tagline: 'Roll twin dice around the 12-tile serpent circuit.', appGame: 'originals_snakes', icon: Waypoints },
  { id: 'russian', name: 'Russian Roulette', category: 'originals', rtp: '99.0%', maxMultiplier: '5.94×', tagline: 'Load 1–5 chambers, spin the cylinder, pull to multiply.', appGame: 'originals_russian_roulette', icon: Crosshair },
  { id: 'moles', name: 'Moles', category: 'arcade', rtp: '99.0%', maxMultiplier: '8.91×', tagline: 'Lift bronze vault hatches across a 3×3 grid for gold.', appGame: 'originals_moles', icon: Hammer },
  { id: 'cashhunt', name: 'Cash Hunt', category: 'arcade', rtp: '99.0%', maxMultiplier: '100×', tagline: 'Shuffle twenty-five hidden multiplier targets and fire.', appGame: 'originals_cash_hunt', icon: Search },
  { id: 'packs', name: 'Packs', category: 'originals', rtp: '99.0%', maxMultiplier: '250×', tagline: 'Tear sealed foil packs to reveal rare artifact tiers.', appGame: 'originals_packs', icon: PackageOpen },
  { id: 'flappy', name: 'Flappy', category: 'arcade', rtp: '99.0%', maxMultiplier: '500×', tagline: 'Thread brushed-brass pillars and bank your multiplier.', appGame: 'originals_flappy', icon: Feather },
  { id: 'marblerace', name: 'Marble Race', category: 'arcade', rtp: '99.0%', maxMultiplier: '3.96×', tagline: 'Back one of four metallic marbles down the racing chute.', appGame: 'originals_marble_race', icon: Orbit },
  { id: 'lines', name: 'Lines', category: 'instant', rtp: '99.0%', maxMultiplier: '150×', tagline: 'Align three harmonic multiplier sliders simultaneously.', appGame: 'originals_lines', icon: AlignVerticalJustifyCenter },
  { id: 'blitz', name: 'Blitz', category: 'instant', rtp: '99.0%', maxMultiplier: '1,000,000×', tagline: 'Ultra-rapid pulse surges racing past your target line.', appGame: 'originals_blitz', icon: Flame },
  { id: 'slice', name: 'Slice', category: 'arcade', rtp: '99.0%', maxMultiplier: '250×', tagline: 'Cleave floating obsidian orbs while avoiding cracked bombs.', appGame: 'originals_slice', icon: Scissors },
  { id: 'blackjack', name: 'Blackjack', category: 'cards', rtp: '99.5%', maxMultiplier: '2.5×', tagline: 'Classic single-hand play with double down, split, and 3:2 naturals.', appGame: 'originals_blackjack', icon: Spade },
  { id: 'roulette', name: 'Roulette', category: 'table', rtp: '97.3%', maxMultiplier: '36×', tagline: 'European single-zero wheel with inside and outside layouts.', appGame: null, icon: Disc },
];

export const HOURGINALS_BY_APP_GAME: Partial<Record<string, HourginalsGame>> = Object.fromEntries(
  HOURGINALS_GAMES.filter((g) => g.appGame).map((g) => [g.appGame as string, g])
);
