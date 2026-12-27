import type { EnemyId } from './enemies';

export type Vec2 = [number, number];

/** Проходимая область. Уровень равен объединению таких областей. */
export type Area =
  | { t: 'path'; a: Vec2; b: Vec2; r: number }
  | { t: 'rect'; c: Vec2; h: Vec2 };

export type PropKind = 'tree' | 'rock' | 'stump' | 'house' | 'well' | 'cart' | 'pillar' | 'brokenPillar' | 'crate' | 'brazier' | 'spire' | 'shroom' | 'ice' | 'sarcophagus' | 'furnace';

export interface PropDef { kind: PropKind; at: Vec2; scale?: number; rot?: number }

/** Размеры препятствий для столкновений: круг (r) или прямоугольник (h). */
export const PROP_SIZE: Record<PropKind, { r?: number; h?: Vec2; tall: boolean }> = {
  tree: { r: 0.6, tall: true },
  rock: { r: 1, tall: false },
  stump: { r: 0.6, tall: false },
  house: { h: [3, 2.4], tall: true },
  well: { r: 1.2, tall: false },
  cart: { h: [1.5, 0.9], tall: false },
  pillar: { r: 0.9, tall: true },
  brokenPillar: { r: 0.9, tall: false },
  crate: { r: 0.8, tall: false },
  brazier: { r: 0.6, tall: false },
  spire: { r: 1.2, tall: true },
  shroom: { r: 0.6, tall: true },
  ice: { r: 0.9, tall: false },
  sarcophagus: { h: [0.8, 1.45], tall: false },
  furnace: { h: [1.7, 1.4], tall: true },
};

export interface SpawnGroup { enemy: EnemyId; count: number; elite?: boolean }

export interface Encounter {
  at: Vec2;
  /** Радиус, в котором появляются враги */
  spread: number;
  /** Первая волна ждёт на месте, следующие приходят после гибели предыдущей */
  waves: SpawnGroup[][];
}

export type ThemeId = 'forest' | 'swamp' | 'village' | 'graveyard' | 'grove' | 'ruins' | 'frost' | 'dungeon' | 'crypt' | 'throne' | 'ash' | 'rift' | 'forge' | 'citadel' | 'arena' | 'camp';

export interface LevelDef {
  id: string;
  theme: ThemeId;
  areas: Area[];
  spawn: Vec2;
  portal: Vec2;
  props: PropDef[];
  scatter: { kind: PropKind; count: number }[];
  encounters: Encounter[];
  /** Множители силы врагов: удобно для новых уровней на старых врагах */
  enemyHp: number;
  enemyDamage: number;
}

/** Арена босса: коридор и круглая площадка с центром в нуле. На центр опираются фазы боссов. */
const bossArena = (props: PropDef[] = []): Pick<LevelDef, 'areas' | 'spawn' | 'portal' | 'props' | 'scatter'> => ({
  areas: [{ t: 'path', a: [-34, 0], b: [-18, 0], r: 5 }, { t: 'path', a: [0, 0], b: [0, 0], r: 23 }],
  spawn: [-32, 0], portal: [14, 0], props, scatter: [],
});
const corners = (kind: PropKind): PropDef[] => [{ kind, at: [-20, 8] }, { kind, at: [-20, -8] }, { kind, at: [15, 15] }, { kind, at: [15, -15] }];
const at = (kind: PropKind, ...pts: Vec2[]): PropDef[] => pts.map((p) => ({ kind, at: p }));
const path = (a: Vec2, b: Vec2, r: number): Area => ({ t: 'path', a, b, r });
const rect = (c: Vec2, h: Vec2): Area => ({ t: 'rect', c, h });
const g = (enemy: EnemyId, count: number, elite = false): SpawnGroup => (elite ? { enemy, count, elite } : { enemy, count });

/**
 * Порядок в массиве равен порядку прохождения.
 * Новый уровень: добавьте объект сюда и название в client/src/i18n.
 */
export const LEVELS: LevelDef[] = [
  // ── Глава I: чаща ──
  {
    id: 'forest', theme: 'forest', enemyHp: 1.1, enemyDamage: 1.1,
    areas: [
      { t: 'path', a: [0, 0], b: [18, -7], r: 7 },
      { t: 'path', a: [18, -7], b: [36, 6], r: 6 },
      { t: 'path', a: [36, 6], b: [39, 7], r: 10.5 },
      { t: 'path', a: [39, 7], b: [58, -2], r: 6 },
      { t: 'path', a: [58, -2], b: [72, -16], r: 6.5 },
      { t: 'path', a: [74, -18], b: [76, -19], r: 11 },
    ],
    spawn: [-2, 1], portal: [79, -21],
    props: [{ kind: 'stump', at: [38, 5] }],
    scatter: [{ kind: 'tree', count: 14 }, { kind: 'rock', count: 9 }, { kind: 'stump', count: 6 }],
    encounters: [
      { at: [15, -6], spread: 4, waves: [[{ enemy: 'mossling', count: 4 }]] },
      { at: [27, -1], spread: 4, waves: [[{ enemy: 'mossling', count: 3 }, { enemy: 'thornling', count: 1 }]] },
      { at: [39, 7], spread: 6, waves: [[{ enemy: 'mossling', count: 5 }, { enemy: 'thornling', count: 2 }]] },
      { at: [57, -2], spread: 4, waves: [[{ enemy: 'mossling', count: 3 }, { enemy: 'thornling', count: 2 }]] },
      { at: [74, -18], spread: 6, waves: [[{ enemy: 'mossling', count: 5 }, { enemy: 'thornling', count: 2 }, { enemy: 'mossling', count: 1, elite: true }]] },
    ],
  },
  {
    id: 'swamp', theme: 'swamp', enemyHp: 1.3, enemyDamage: 1.2,
    areas: [path([0, 0], [16, 8], 6), path([16, 8], [34, 4], 6), path([36, 3], [38, 2], 10), path([38, 2], [40, -20], 5.5), path([40, -22], [42, -24], 9.5), path([42, -24], [62, -28], 6), path([66, -28], [68, -28], 11)],
    spawn: [-2, -1], portal: [73, -28],
    props: [...at('shroom', [33, 8], [44, -2], [36, -28], [48, -19])],
    scatter: [{ kind: 'shroom', count: 8 }, { kind: 'tree', count: 10 }, { kind: 'stump', count: 5 }, { kind: 'rock', count: 5 }],
    encounters: [
      { at: [15, 7], spread: 4, waves: [[g('mossling', 4),g('foghound', 1)]] },
      { at: [37, 2], spread: 6, waves: [[g('mossling', 4),g('thornling', 3)]] },
      { at: [39, -12], spread: 3, waves: [[g('foghound', 3)]] },
      { at: [41, -23], spread: 6, waves: [[g('mossling', 4),g('thornling', 2)], [g('foghound', 4)]] },
      { at: [67, -28], spread: 6, waves: [[g('foghound', 3),g('thornling', 3),g('thornling', 1, true)]] },
    ],
  },
  {
    id: 'village', theme: 'village', enemyHp: 1.55, enemyDamage: 1.4,
    areas: [
      { t: 'path', a: [0, 0], b: [22, 0], r: 6 },
      { t: 'rect', c: [36, 0], h: [16, 15] },
      { t: 'path', a: [36, 10], b: [36, 32], r: 6 },
      { t: 'rect', c: [44, 40], h: [17, 11] },
      { t: 'path', a: [58, 40], b: [76, 34], r: 6.5 },
      { t: 'path', a: [80, 32], b: [82, 32], r: 11 },
    ],
    spawn: [-2, 0], portal: [85, 32],
    props: [
      { kind: 'house', at: [27, -9] }, { kind: 'house', at: [44, -9] }, { kind: 'house', at: [46, 9] },
      { kind: 'well', at: [36, 0] }, { kind: 'house', at: [35, 46] }, { kind: 'house', at: [52, 46] },
      { kind: 'cart', at: [43, 34] }, { kind: 'cart', at: [14, 3] },
    ],
    scatter: [{ kind: 'crate', count: 9 }, { kind: 'tree', count: 7 }, { kind: 'rock', count: 6 }],
    encounters: [
      { at: [16, 0], spread: 4, waves: [[{ enemy: 'ghoul', count: 3 }, { enemy: 'foghound', count: 2 }]] },
      { at: [37, -3], spread: 7, waves: [[{ enemy: 'ghoul', count: 3 }, { enemy: 'marauder', count: 3 }], [{ enemy: 'foghound', count: 5 }]] },
      { at: [36, 24], spread: 4, waves: [[{ enemy: 'foghound', count: 4 }, { enemy: 'marauder', count: 1 }]] },
      { at: [45, 39], spread: 7, waves: [[{ enemy: 'marauder', count: 3 }, { enemy: 'ghoul', count: 4 }]] },
      { at: [80, 32], spread: 6, waves: [[{ enemy: 'foghound', count: 4 }, { enemy: 'marauder', count: 3 }, { enemy: 'ghoul', count: 1, elite: true }]] },
    ],
  },
  {
    id: 'graveyard', theme: 'graveyard', enemyHp: 1.8, enemyDamage: 1.55,
    areas: [path([0, 0], [18, 0], 6), rect([32, 0], [14, 13]), path([32, -10], [32, -30], 5.5), rect([42, -40], [18, 11]), path([58, -40], [74, -34], 6), path([78, -32], [80, -32], 11)],
    spawn: [-2, 0], portal: [85, -32],
    props: [...at('sarcophagus', [24, -7], [30, -7], [36, -7], [24, 7], [30, 7], [36, 7], [32, -46], [38, -46], [44, -46], [50, -46])],
    scatter: [{ kind: 'tree', count: 9 }, { kind: 'rock', count: 7 }],
    encounters: [
      { at: [15, 0], spread: 4, waves: [[g('ghoul', 4)]] },
      { at: [32, 0], spread: 7, waves: [[g('ghoul', 4),g('marauder', 3)], [g('foghound', 5)]] },
      { at: [32, -22], spread: 3, waves: [[g('foghound', 2),g('ghoul', 2)]] },
      { at: [43, -39], spread: 7, waves: [[g('ghoul', 5),g('marauder', 2)], [g('shade', 3)]] },
      { at: [78, -32], spread: 6, waves: [[g('marauder', 3),g('shade', 2),g('ghoul', 1, true)]] },
    ],
  },
  {
    id: 'grove', theme: 'grove', enemyHp: 1.4, enemyDamage: 1.45, ...bossArena(corners('shroom')),
    encounters: [{ at: [6, 0], spread: 0, waves: [[g('rootlord', 1)]] }],
  },
  // ── Глава II: мёртвое королевство ──
  {
    id: 'ruins', theme: 'ruins', enemyHp: 2.5, enemyDamage: 1.9,
    areas: [
      { t: 'rect', c: [0, 0], h: [9, 9] },
      { t: 'rect', c: [16, 0], h: [9, 4.5] },
      { t: 'rect', c: [36, 0], h: [13, 13] },
      { t: 'rect', c: [36, -20], h: [4.5, 10] },
      { t: 'rect', c: [36, -40], h: [14, 12] },
      { t: 'rect', c: [57, -40], h: [9, 4.5] },
      { t: 'rect', c: [77, -40], h: [13, 13] },
    ],
    spawn: [-4, 0], portal: [84, -40],
    props: [
      { kind: 'pillar', at: [29, -7] }, { kind: 'pillar', at: [43, -7] }, { kind: 'brokenPillar', at: [29, 7] }, { kind: 'pillar', at: [43, 7] },
      { kind: 'pillar', at: [28, -45] }, { kind: 'brokenPillar', at: [44, -45] }, { kind: 'pillar', at: [28, -35] }, { kind: 'pillar', at: [44, -35] },
      { kind: 'pillar', at: [71, -47] }, { kind: 'pillar', at: [83, -47] }, { kind: 'brokenPillar', at: [71, -33] }, { kind: 'pillar', at: [83, -33] },
      { kind: 'brazier', at: [6, 7] }, { kind: 'brazier', at: [6, -7] }, { kind: 'brazier', at: [77, -51] },
    ],
    scatter: [{ kind: 'rock', count: 8 }, { kind: 'brokenPillar', count: 4 }],
    encounters: [
      { at: [17, 0], spread: 3, waves: [[{ enemy: 'shade', count: 4 }]] },
      { at: [36, 0], spread: 7, waves: [[{ enemy: 'sentinel', count: 1 }, { enemy: 'shade', count: 3 }, { enemy: 'adept', count: 2 }]] },
      { at: [36, -21], spread: 3, waves: [[{ enemy: 'shade', count: 4 }]] },
      { at: [36, -40], spread: 7, waves: [[{ enemy: 'sentinel', count: 2 }, { enemy: 'adept', count: 2 }], [{ enemy: 'shade', count: 5 }]] },
      { at: [77, -40], spread: 7, waves: [[{ enemy: 'sentinel', count: 1, elite: true }, { enemy: 'adept', count: 3 }, { enemy: 'shade', count: 3 }]] },
    ],
  },
  {
    id: 'frost', theme: 'frost', enemyHp: 2.9, enemyDamage: 2.05,
    areas: [path([0, 0], [20, -4], 6), path([20, -4], [30, -20], 6), path([32, -22], [34, -24], 10.5), path([34, -24], [56, -22], 5.5), path([58, -20], [60, -18], 10.5), path([60, -18], [66, 6], 6), path([68, 12], [70, 14], 11)],
    spawn: [-2, 1], portal: [73, 18],
    props: [...at('ice', [29, -28], [39, -19], [54, -14], [65, -23], [63, 16])],
    scatter: [{ kind: 'tree', count: 12 }, { kind: 'ice', count: 8 }, { kind: 'rock', count: 5 }],
    encounters: [
      { at: [17, -3], spread: 4, waves: [[g('foghound', 5)]] },
      { at: [33, -23], spread: 6, waves: [[g('sentinel', 1),g('shade', 3),g('adept', 1)]] },
      { at: [47, -23], spread: 3, waves: [[g('foghound', 3),g('marauder', 3)]] },
      { at: [59, -19], spread: 6, waves: [[g('adept', 2),g('shade', 4)], [g('foghound', 6)]] },
      { at: [68, 12], spread: 6, waves: [[g('adept', 2),g('shade', 3),g('sentinel', 1, true)]] },
    ],
  },
  {
    id: 'dungeon', theme: 'dungeon', enemyHp: 2.9, enemyDamage: 2,
    areas: [
      { t: 'rect', c: [0, 0], h: [8, 8] },
      { t: 'rect', c: [15, 0], h: [9, 4] },
      { t: 'rect', c: [38, 0], h: [16, 15] },
      { t: 'rect', c: [38, 21], h: [4, 8] },
      { t: 'rect', c: [38, 40], h: [15, 13] },
      { t: 'rect', c: [60, 40], h: [9, 4] },
      { t: 'rect', c: [81, 40], h: [14, 14] },
    ],
    spawn: [-4, 0], portal: [90, 40],
    props: [
      { kind: 'pillar', at: [30, -8] }, { kind: 'pillar', at: [46, -8] }, { kind: 'pillar', at: [30, 8] }, { kind: 'pillar', at: [46, 8] },
      { kind: 'pillar', at: [30, 40] }, { kind: 'pillar', at: [46, 40] },
      { kind: 'brazier', at: [24, -13] }, { kind: 'brazier', at: [52, -13] }, { kind: 'brazier', at: [25, 51] }, { kind: 'brazier', at: [51, 51] },
      { kind: 'pillar', at: [74, 33] }, { kind: 'pillar', at: [88, 33] }, { kind: 'pillar', at: [74, 47] }, { kind: 'pillar', at: [88, 47] },
      { kind: 'brazier', at: [81, 28] }, { kind: 'brazier', at: [81, 52] },
    ],
    scatter: [{ kind: 'crate', count: 10 }],
    encounters: [
      { at: [16, 0], spread: 3, waves: [[{ enemy: 'skitter', count: 5 }]] },
      { at: [38, 0], spread: 9, waves: [
        [{ enemy: 'skitter', count: 5 }, { enemy: 'cultist', count: 2 }],
        [{ enemy: 'jailer', count: 1 }, { enemy: 'skitter', count: 5 }],
        [{ enemy: 'jailer', count: 1, elite: true }, { enemy: 'cultist', count: 2 }],
      ] },
      { at: [38, 40], spread: 8, waves: [
        [{ enemy: 'cultist', count: 3 }, { enemy: 'skitter', count: 4 }],
        [{ enemy: 'sentinel', count: 1, elite: true }, { enemy: 'cultist', count: 1 }],
      ] },
      { at: [81, 40], spread: 8, waves: [
        [{ enemy: 'jailer', count: 1 }, { enemy: 'cultist', count: 3 }],
        [{ enemy: 'skitter', count: 8 }],
        [{ enemy: 'jailer', count: 1, elite: true }, { enemy: 'cultist', count: 1, elite: true }],
      ] },
    ],
  },
  {
    id: 'crypt', theme: 'crypt', enemyHp: 3.5, enemyDamage: 2.25,
    areas: [rect([0, 0], [8, 7]), rect([0, -16], [4, 11.5]), rect([0, -36], [14, 12]), rect([24, -36], [12.5, 4]), rect([48, -36], [14, 14]), rect([48, -14], [4, 10.5]), rect([48, 6], [15, 13]), rect([72, 6], [11.5, 4]), rect([92, 6], [12, 12])],
    spawn: [-3, 2], portal: [99, 6],
    props: [...at('sarcophagus', [-9, -42], [-3, -42], [3, -42], [9, -42], [39, 13], [45, 13], [51, 13], [57, 13]), ...at('pillar', [41, -43], [55, -43], [41, -29], [55, -29], [86, 0], [86, 12]), ...at('brazier', [-12, -26], [12, -26], [36, -48], [60, -48], [35, -5], [61, -5])],
    scatter: [{ kind: 'rock', count: 6 }, { kind: 'pillar', count: 2 }],
    encounters: [
      { at: [0, -16], spread: 3, waves: [[g('skitter', 5)]] },
      { at: [0, -35], spread: 7, waves: [[g('ghoul', 4),g('cultist', 2)], [g('shade', 4)]] },
      { at: [24, -36], spread: 3, waves: [[g('skitter', 6)]] },
      { at: [48, -36], spread: 8, waves: [[g('jailer', 1),g('cultist', 2)], [g('shade', 5),g('adept', 1)]] },
      { at: [48, 5], spread: 7, waves: [[g('cultist', 3),g('ghoul', 4)], [g('skitter', 7)]] },
      { at: [91, 6], spread: 7, waves: [[g('jailer', 1, true),g('adept', 2),g('shade', 3)]] },
    ],
  },
  {
    id: 'throne', theme: 'throne', enemyHp: 3, enemyDamage: 2.1, ...bossArena(corners('brazier')),
    encounters: [{ at: [6, 0], spread: 0, waves: [[g('lich', 1)]] }],
  },
  // ── Глава III: дорога к вулкану ──
  {
    id: 'ash', theme: 'ash', enemyHp: 4.8, enemyDamage: 2.75,
    areas: [path([0, 0], [20, 6], 6.5), path([20, 6], [38, -2], 6), path([42, -3], [44, -3], 11.5), path([46, -3], [52, 18], 6), path([54, 22], [56, 24], 11), path([56, 24], [78, 28], 6), path([82, 28], [84, 28], 11.5)],
    spawn: [-2, 0], portal: [89, 28],
    props: [...at('spire', [38, -9], [49, 3], [50, 28], [79, 34])],
    scatter: [{ kind: 'tree', count: 9 }, { kind: 'rock', count: 10 }],
    encounters: [
      { at: [17, 5], spread: 4, waves: [[g('emberling', 6)]] },
      { at: [43, -3], spread: 7, waves: [[g('emberling', 5),g('marauder', 3)], [g('foghound', 6)]] },
      { at: [50, 11], spread: 3, waves: [[g('emberling', 4),g('cultist', 1)]] },
      { at: [55, 23], spread: 7, waves: [[g('cultist', 2),g('emberling', 5)], [g('sentinel', 1),g('marauder', 3)]] },
      { at: [83, 28], spread: 7, waves: [[g('emberling', 5),g('cultist', 2),g('marauder', 1, true)]] },
    ],
  },
  {
    id: 'rift', theme: 'rift', enemyHp: 5.5, enemyDamage: 2.95,
    areas: [path([0, 0], [18, 0], 5), path([20, 0], [22, 0], 9), path([22, 0], [24, -22], 5), path([26, -26], [28, -27], 10), path([28, -27], [50, -27], 5), path([54, -27], [55, -26], 10), path([55, -26], [56, -4], 5), path([58, 0], [60, 1], 11)],
    spawn: [-1, 0], portal: [65, 2],
    props: [...at('spire', [25, 5], [21, -29], [58, -32])],
    scatter: [{ kind: 'rock', count: 9 }],
    encounters: [
      { at: [20, 0], spread: 5, waves: [[g('emberling', 5),g('adept', 1)]] },
      { at: [23, -13], spread: 3, waves: [[g('emberling', 4)]] },
      { at: [27, -26], spread: 6, waves: [[g('sentinel', 1),g('adept', 2)], [g('emberling', 6)]] },
      { at: [41, -27], spread: 3, waves: [[g('shade', 5)]] },
      { at: [54, -26], spread: 6, waves: [[g('cultist', 2),g('shade', 4)], [g('emberling', 6)]] },
      { at: [59, 0], spread: 6, waves: [[g('sentinel', 1, true),g('adept', 2),g('emberling', 4)]] },
    ],
  },
  {
    id: 'forge', theme: 'forge', enemyHp: 6.1, enemyDamage: 3.15,
    areas: [rect([0, 0], [8, 7]), rect([18, 0], [12.5, 4.5]), rect([42, 0], [14, 14]), rect([42, -23], [4.5, 11.5]), rect([42, -45], [15, 13]), rect([66, -45], [11.5, 4.5]), rect([88, -45], [13, 13])],
    spawn: [-4, 0], portal: [95, -45],
    props: [...at('furnace', [36, -11], [48, -11], [32, -55], [42, -55], [52, -55], [83, -55], [93, -55]), ...at('brazier', [30, 11], [54, 11], [29, -35], [55, -35], [78, -35]), ...at('pillar', [36, 6], [48, 6], [35, -44], [49, -44], [83, -40], [93, -40])],
    scatter: [{ kind: 'crate', count: 10 }],
    encounters: [
      { at: [18, 0], spread: 3, waves: [[g('emberling', 6)]] },
      { at: [42, 0], spread: 8, waves: [[g('jailer', 1),g('emberling', 4)], [g('cultist', 3),g('emberling', 4)]] },
      { at: [42, -23], spread: 3, waves: [[g('skitter', 7)]] },
      { at: [42, -45], spread: 8, waves: [[g('jailer', 1),g('sentinel', 1)], [g('emberling', 7),g('cultist', 2)]] },
      { at: [87, -45], spread: 7, waves: [[g('cultist', 2),g('emberling', 5)], [g('jailer', 1, true),g('sentinel', 1)]] },
    ],
  },
  {
    id: 'citadel', theme: 'citadel', enemyHp: 6.8, enemyDamage: 3.4,
    areas: [rect([0, 0], [9, 9]), rect([0, 18], [4.5, 11.5]), rect([0, 41], [15, 14]), rect([24, 41], [11.5, 4.5]), rect([48, 41], [15, 15]), rect([48, 18], [4.5, 10.5]), rect([48, -5], [14, 15]), rect([72, -5], [12.5, 4.5]), rect([94, -5], [13, 13])],
    spawn: [0, -4], portal: [101, -5],
    props: [...at('pillar', [-8, 34], [8, 34], [-8, 48], [8, 48], [41, 34], [55, 34], [41, 48], [55, 48], [41, -11], [55, -11], [41, 1], [55, 1], [88, -12], [88, 2]), ...at('brazier', [-7, -7], [7, -7], [-13, 53], [13, 53], [35, 54], [61, 54], [36, -18], [60, -18], [94, -16], [94, 6])],
    scatter: [{ kind: 'brokenPillar', count: 3 }],
    encounters: [
      { at: [0, 18], spread: 3, waves: [[g('shade', 5)]] },
      { at: [0, 41], spread: 8, waves: [[g('sentinel', 2),g('adept', 2)], [g('shade', 6)]] },
      { at: [24, 41], spread: 3, waves: [[g('emberling', 7)]] },
      { at: [48, 41], spread: 8, waves: [[g('jailer', 2),g('cultist', 2)], [g('shade', 4),g('adept', 3)]] },
      { at: [48, -5], spread: 8, waves: [[g('cultist', 4),g('emberling', 5)], [g('sentinel', 1, true),g('shade', 4)]] },
      { at: [93, -5], spread: 7, waves: [[g('jailer', 1, true),g('cultist', 2)], [g('sentinel', 1, true),g('adept', 2),g('shade', 3)]] },
    ],
  },
  {
    id: 'arena', theme: 'arena', enemyHp: 4.6, enemyDamage: 2.75,
    areas: [
      { t: 'path', a: [-34, 0], b: [-18, 0], r: 5 },
      { t: 'path', a: [0, 0], b: [0, 0], r: 23 },
    ],
    spawn: [-32, 0], portal: [14, 0],
    props: [
      { kind: 'brazier', at: [-20, 8] }, { kind: 'brazier', at: [-20, -8] },
      { kind: 'brazier', at: [15, 15] }, { kind: 'brazier', at: [15, -15] },
    ],
    scatter: [],
    encounters: [{ at: [6, 0], spread: 0, waves: [[{ enemy: 'colossus', count: 1 }]] }],
  },
];
