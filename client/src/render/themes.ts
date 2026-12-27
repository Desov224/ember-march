import type { PropKind, ThemeId } from '../../../shared/config/levels';

export interface Theme {
  ground: [string, string];
  edge: [string, string];
  /** Цвет каменных бортиков и стен */
  stone: string;
  /** Подъём рельефа за краем: >0 холмы, <0 обрыв */
  slope: number;
  tiles: boolean;
  lava: boolean;
  fog: string; fogNear: number; fogFar: number;
  sky: string; bounce: string; ambient: number;
  sun: string; sunPower: number; sunDir: [number, number, number];
  props: Partial<Record<PropKind, string[]>>;
  /** Чем заполнен край уровня: [модель, доля, масштаб] */
  border: [string, number, number][];
  borderStep: number;
  wall?: string;
  /** Мелочи внутри уровня: [модель, штук на 100 м²] */
  detail: [string, number][];
  motes: string;
}

export const THEMES: Record<ThemeId, Theme> = {
  forest: {
    ground: ['#5663b0', '#6c7bc8'], edge: ['#2a7c78', '#48ae8c'], stone: '#c884cf', slope: 0.3, tiles: false, lava: false,
    fog: '#4450a0', fogNear: 34, fogFar: 78, sky: '#ccd2ff', bounce: '#6a5ab4', ambient: 1.75, sun: '#ffe8d4', sunPower: 2.7, sunDir: [-0.5, 1, 0.35],
    props: { tree: ['tree', 'tree2'], rock: ['rock'] },
    border: [['tree', 5, 1.25], ['tree2', 4, 1.15], ['tree3', 0.7, 1.1], ['rock', 1, 1.2]], borderStep: 2.9,
    detail: [['grass', 24], ['flower', 5], ['flower2', 4], ['mushroom', 2]], motes: '#fff6b0',
  },
  village: {
    ground: ['#745fa8', '#8d75c0'], edge: ['#467c88', '#78ae92'], stone: '#ec9c96', slope: 0.2, tiles: false, lava: false,
    fog: '#76589e', fogNear: 32, fogFar: 80, sky: '#dcd0ff', bounce: '#7a5aa8', ambient: 1.75, sun: '#ffd8b8', sunPower: 2.7, sunDir: [-0.8, 0.72, -0.1],
    props: { tree: ['tree3', 'deadtree'], rock: ['rock2'] },
    border: [['tree3', 3, 1.1], ['deadtree', 2, 1.1], ['fence', 2.4, 1.2], ['grave', 1.4, 1.2], ['house', 0.55, 1], ['rock2', 1, 1.1]], borderStep: 3.5,
    detail: [['grass2', 18], ['rubble', 1.6], ['grave', 0.7], ['mushroom', 1]], motes: '#ffd9a0',
  },
  ruins: {
    ground: ['#4a689e', '#5e80ba'], edge: ['#283d68', '#336078'], stone: '#7ba2dc', slope: -0.5, tiles: true, lava: false,
    fog: '#1d2d62', fogNear: 30, fogFar: 66, sky: '#b0ccff', bounce: '#4a5aa0', ambient: 1.7, sun: '#dce6ff', sunPower: 2.3, sunDir: [-0.4, 1, 0.5],
    props: { rock: ['rock2'], pillar: ['pillar'] },
    border: [['pillar', 1.6, 1.1], ['brokenPillar', 1.6, 1.1], ['deadtree', 1, 1.2]], borderStep: 7, wall: 'wall',
    detail: [['rubble', 3], ['grass', 6], ['mushroom', 2.4]], motes: '#7ff0e0',
  },
  dungeon: {
    ground: ['#624f9c', '#7964b6'], edge: ['#2a2050', '#382c64'], stone: '#a676dc', slope: -0.8, tiles: true, lava: false,
    fog: '#20154a', fogNear: 28, fogFar: 62, sky: '#cfc0ff', bounce: '#7a52a8', ambient: 1.8, sun: '#ffe2d4', sunPower: 2.1, sunDir: [-0.3, 1, 0.5],
    props: { pillar: ['pillar2'], rock: ['rock2'] },
    border: [], borderStep: 8, wall: 'wall2',
    detail: [['rubble', 3.4], ['mushroom', 0.7]], motes: '#ff9a5c',
  },
  arena: {
    ground: ['#5c4e92', '#7462aa'], edge: ['#3c2f5c', '#543f6c'], stone: '#d8769c', slope: -0.7, tiles: false, lava: true,
    fog: '#491b4c', fogNear: 36, fogFar: 82, sky: '#dcd0ff', bounce: '#b05080', ambient: 1.7, sun: '#ffe0d0', sunPower: 2.5, sunDir: [-0.5, 1, 0.3],
    props: { rock: ['basalt'], spire: ['spire'] },
    border: [['spire', 2, 1.2], ['spire2', 2, 1.1], ['basalt', 2, 1.6]], borderStep: 4,
    detail: [['rubble', 1.4]], motes: '#ff7a30',
  },
  swamp: {
    ground: ['#47789c', '#5a93b0'], edge: ['#29685f', '#4f9e78'], stone: '#8cc48e', slope: 0.16, tiles: false, lava: false,
    fog: '#397684', fogNear: 28, fogFar: 68, sky: '#cdeeff', bounce: '#4f8a8a', ambient: 1.7, sun: '#f0f4d0', sunPower: 2.4, sunDir: [-0.4, 1, 0.45],
    props: { tree: ['deadtree', 'tree2'], rock: ['rock'], shroom: ['shroom'] },
    border: [['tree2', 3, 1.15], ['deadtree', 2.4, 1.2], ['shroom', 2, 1.2], ['rock', 0.8, 1.1]], borderStep: 3.1,
    detail: [['grass', 20], ['mushroom', 2.5], ['flower2', 3]], motes: '#c8ffb0',
  },
  graveyard: {
    ground: ['#66669e', '#7e7eb8'], edge: ['#3a4c78', '#526c8e'], stone: '#a6a4dc', slope: 0.18, tiles: false, lava: false,
    fog: '#3c3e7a', fogNear: 30, fogFar: 72, sky: '#c6ccff', bounce: '#5c5a9a', ambient: 1.75, sun: '#dcdcff', sunPower: 2.4, sunDir: [-0.7, 0.85, -0.1],
    props: { tree: ['deadtree'], rock: ['rock2'] },
    border: [['deadtree', 3, 1.2], ['grave', 3, 1.3], ['fence', 2, 1.2], ['rock2', 1, 1.1]], borderStep: 3.3,
    detail: [['grass2', 12], ['grave', 1.6], ['bones', 0.9], ['rubble', 1]], motes: '#a8b8ff',
  },
  grove: {
    ground: ['#5a66a0', '#707db8'], edge: ['#216c5c', '#42a47a'], stone: '#b88ee4', slope: 0.32, tiles: false, lava: false,
    fog: '#2c667a', fogNear: 34, fogFar: 78, sky: '#d0e8ff', bounce: '#5a6ab0', ambient: 1.7, sun: '#f0f8cc', sunPower: 2.5, sunDir: [-0.5, 1, 0.35],
    props: { shroom: ['shroom'] },
    border: [['tree', 4, 1.4], ['tree2', 3, 1.3], ['shroom', 2, 1.5], ['stump', 1, 1.3]], borderStep: 3,
    detail: [['grass', 14], ['mushroom', 1], ['flower', 3]], motes: '#b8ff6a',
  },
  frost: {
    ground: ['#7a9ad8', '#96b6ec'], edge: ['#cde0fa', '#a6c4ee'], stone: '#a6d2ff', slope: 0.3, tiles: false, lava: false,
    fog: '#8aaee8', fogNear: 32, fogFar: 76, sky: '#dcecff', bounce: '#7a94d0', ambient: 1.45, sun: '#fff0e4', sunPower: 2.2, sunDir: [-0.55, 0.9, 0.3],
    props: { tree: ['snowpine'], rock: ['rock2'], ice: ['ice'] },
    border: [['snowpine', 5, 1.25], ['ice', 1.4, 1.3], ['rock2', 1, 1.2]], borderStep: 3,
    detail: [['rubble', 1.6], ['ice', 0.5]], motes: '#ffffff',
  },
  crypt: {
    ground: ['#40748c', '#548ea2'], edge: ['#1a3448', '#26485a'], stone: '#6cc0b2', slope: -0.6, tiles: true, lava: false,
    fog: '#112e48', fogNear: 28, fogFar: 62, sky: '#b0e4f0', bounce: '#4a7a9a', ambient: 1.75, sun: '#dcfff4', sunPower: 2.1, sunDir: [-0.35, 1, 0.5],
    props: { pillar: ['pillar'], rock: ['bones', 'rock2'] },
    border: [], borderStep: 8, wall: 'wall',
    detail: [['bones', 2], ['rubble', 2.4], ['mushroom', 1]], motes: '#8bffb0',
  },
  throne: {
    ground: ['#5654aa', '#6c6ac6'], edge: ['#262250', '#343064'], stone: '#b48af2', slope: -0.7, tiles: true, lava: false,
    fog: '#1f174c', fogNear: 34, fogFar: 78, sky: '#c8c2ff', bounce: '#6a4aa0', ambient: 1.75, sun: '#e8dcff', sunPower: 2.4, sunDir: [-0.5, 1, 0.3],
    props: {  },
    border: [['pillar', 2, 1.4], ['brokenPillar', 2, 1.2]], borderStep: 6,
    detail: [['bones', 1], ['rubble', 1]], motes: '#c08aff',
  },
  ash: {
    ground: ['#7c6290', '#9678a8'], edge: ['#574468', '#70567a'], stone: '#e0988e', slope: 0.24, tiles: false, lava: false,
    fog: '#86587c', fogNear: 32, fogFar: 78, sky: '#ffdce4', bounce: '#8a5a88', ambient: 1.65, sun: '#ffd8bc', sunPower: 2.6, sunDir: [-0.7, 0.8, 0.2],
    props: { tree: ['deadtree'], rock: ['basalt'], spire: ['spire2'] },
    border: [['deadtree', 2.4, 1.2], ['basalt', 2.4, 1.4], ['spire2', 1.6, 1.1]], borderStep: 3.6,
    detail: [['bones', 1.4], ['rubble', 3]], motes: '#ffc090',
  },
  rift: {
    ground: ['#664c8a', '#7e609e'], edge: ['#40305a', '#583f6c'], stone: '#e0788e', slope: -0.7, tiles: false, lava: true,
    fog: '#581e4a', fogNear: 34, fogFar: 78, sky: '#e4d0f4', bounce: '#c0587a', ambient: 1.7, sun: '#ffdccc', sunPower: 2.4, sunDir: [-0.4, 1, 0.4],
    props: { rock: ['basalt'], spire: ['spire'] },
    border: [['spire', 2, 1.2], ['basalt', 2.4, 1.7], ['spire2', 1.4, 1.2]], borderStep: 4.4,
    detail: [['rubble', 2]], motes: '#ff8a40',
  },
  forge: {
    ground: ['#765684', '#906c9e'], edge: ['#38223c', '#482c4a'], stone: '#ea8e70', slope: -0.8, tiles: true, lava: true,
    fog: '#3b1532', fogNear: 28, fogFar: 64, sky: '#ffd8dc', bounce: '#b05a6a', ambient: 1.7, sun: '#ffe0cc', sunPower: 2.2, sunDir: [-0.3, 1, 0.5],
    props: { pillar: ['pillar2'], rock: ['basalt'] },
    border: [], borderStep: 8, wall: 'wall2',
    detail: [['rubble', 3]], motes: '#ffa040',
  },
  citadel: {
    ground: ['#684e96', '#8062ae'], edge: ['#2c1a3c', '#3c2650'], stone: '#e26e9c', slope: -0.8, tiles: true, lava: true,
    fog: '#371342', fogNear: 28, fogFar: 64, sky: '#f0ccec', bounce: '#a04a80', ambient: 1.75, sun: '#ffdcd8', sunPower: 2.2, sunDir: [-0.35, 1, 0.45],
    props: { pillar: ['pillar2'], rock: ['basalt'] },
    border: [], borderStep: 8, wall: 'wall2',
    detail: [['bones', 1.2], ['rubble', 2.4]], motes: '#ff6a5a',
  },
  camp: {
    ground: ['#565290', '#6c66aa'], edge: ['#215c6a', '#38867c'], stone: '#c884cf', slope: 0.16, tiles: false, lava: false,
    fog: '#182150', fogNear: 14, fogFar: 40, sky: '#7a92e0', bounce: '#3a3470', ambient: 0.95, sun: '#a8b8ff', sunPower: 1.3, sunDir: [-0.6, 1, -0.5],
    props: {},
    border: [['tree', 5, 1.2], ['tree2', 3, 1.1], ['rock', 1, 1.1]], borderStep: 2.7,
    detail: [['grass', 26], ['flower2', 5], ['mushroom', 4]], motes: '#ffb060',
  },
};
