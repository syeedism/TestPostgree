import type { ThemeMode } from './theme';
import type { WalletType } from '../types';

export interface WalletThemeSpec {
  id: WalletType;
  label: string;
  tag: string;
  metaDark: string;
  metaLight: string;
}

export const WALLET_THEME_SPECS: Record<WalletType, WalletThemeSpec> = {
  main: {
    id: 'main',
    label: 'Main',
    tag: 'Gold Vault',
    metaDark: '#0B1020',
    metaLight: '#FAF6F0',
  },
  rain: {
    id: 'rain',
    label: 'Rain',
    tag: 'Azure Pool',
    metaDark: '#0B1018',
    metaLight: '#E8DAC6',
  },
  bonus: {
    id: 'bonus',
    label: 'Bonus',
    tag: 'Ruby Boost',
    metaDark: '#150D11',
    metaLight: '#E8DAC6',
  },
};

export function applyWalletTheme(wallet: WalletType, mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.walletTheme = wallet;
  const spec = WALLET_THEME_SPECS[wallet] || WALLET_THEME_SPECS.main;
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', mode === 'dark' ? spec.metaDark : spec.metaLight);
  }
}
