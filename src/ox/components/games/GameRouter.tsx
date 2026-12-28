import React from 'react';
import { GameCommonProps } from './GameFrame.tsx';
import {
  BaccaratGame,
  BarsGame,
  CasesGame,
  DartsGame,
  DiamondsGame,
  DiceGame,
  LimboGame,
  PacksGame,
  RouletteGame,
  TarotGame,
  WheelGame,
} from './InstantGames.tsx';
import { CrashGame, KenoGame, PlinkoGame, SlideGame } from './CrashAndSlideGames.tsx';
import {
  ChickenGame,
  DrillGame,
  FlipGame,
  MinesGame,
  MolesGame,
  PumpGame,
  RpsGame,
  SnakesGame,
  TowerGame,
} from './GridAndSessionGames.tsx';
import { BlackjackGame, HiLoGame, VideoPokerGame } from './CardAndTableGames.tsx';
import { SlotGame } from './SlotGames.tsx';

export const GameRouter: React.FC<GameCommonProps> = (props) => {
  switch (props.meta.slug) {
    case 'dice':
    case 'primedice':
      return <DiceGame {...props} />;
    case 'limbo':
      return <LimboGame {...props} />;
    case 'mines':
      return <MinesGame {...props} />;
    case 'plinko':
      return <PlinkoGame {...props} />;
    case 'crash':
      return <CrashGame {...props} />;
    case 'slide':
      return <SlideGame {...props} />;
    case 'keno':
      return <KenoGame {...props} />;
    case 'chicken':
      return <ChickenGame {...props} />;
    case 'moles':
      return <MolesGame {...props} />;
    case 'darts':
      return <DartsGame {...props} />;
    case 'pump':
      return <PumpGame {...props} />;
    case 'snakes':
      return <SnakesGame {...props} />;
    case 'bars':
      return <BarsGame {...props} />;
    case 'flip':
      return <FlipGame {...props} />;
    case 'blackjack':
      return <BlackjackGame {...props} />;
    case 'hilo':
      return <HiLoGame {...props} />;
    case 'tarot':
      return <TarotGame {...props} />;
    case 'rock-paper-scissors':
      return <RpsGame {...props} />;
    case 'cases':
      return <CasesGame {...props} />;
    case 'tower':
      return <TowerGame {...props} />;
    case 'tome-of-life':
    case 'scarab-spin':
    case 'blue-samurai':
      return <SlotGame {...props} />;
    case 'wheel':
      return <WheelGame {...props} />;
    case 'diamonds':
      return <DiamondsGame {...props} />;
    case 'packs':
      return <PacksGame {...props} />;
    case 'roulette':
      return <RouletteGame {...props} />;
    case 'video-poker':
      return <VideoPokerGame {...props} />;
    case 'baccarat':
      return <BaccaratGame {...props} />;
    case 'drill':
      return <DrillGame {...props} />;
    default:
      return <DiceGame {...props} />;
  }
};
