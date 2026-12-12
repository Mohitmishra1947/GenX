import type { NeonThemeId } from '../types/amp';

export interface NeonThemeConfig {
  id: NeonThemeId;
  label: string;
  hex: string;
  rgb: string;
  soft: string;
  threeHex: number;
}

export const NEON_THEMES: Record<NeonThemeId, NeonThemeConfig> = {
  mono: {
    id: 'mono',
    label: 'Mono',
    hex: '#ffffff',
    rgb: '255, 255, 255',
    soft: 'rgba(255, 255, 255, 0.16)',
    threeHex: 0xffffff,
  },
  cyan: {
    id: 'cyan',
    label: 'Cyan',
    hex: '#00f0ff',
    rgb: '0, 240, 255',
    soft: 'rgba(0, 240, 255, 0.2)',
    threeHex: 0x00f0ff,
  },
  violet: {
    id: 'violet',
    label: 'Violet',
    hex: '#c084fc',
    rgb: '192, 132, 252',
    soft: 'rgba(192, 132, 252, 0.22)',
    threeHex: 0xc084fc,
  },
  emerald: {
    id: 'emerald',
    label: 'Emerald',
    hex: '#00ff9d',
    rgb: '0, 255, 157',
    soft: 'rgba(0, 255, 157, 0.2)',
    threeHex: 0x00ff9d,
  },
  crimson: {
    id: 'crimson',
    label: 'Crimson',
    hex: '#ff3366',
    rgb: '255, 51, 102',
    soft: 'rgba(255, 51, 102, 0.22)',
    threeHex: 0xff3366,
  },
};
