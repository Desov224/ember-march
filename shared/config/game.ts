/** Общие правила игры. Здесь меняются темп, лимиты и баланс кооператива. */
export const GAME = {
  /** Лимит игроков в комнате. Сервер может переопределить через переменную MAX_PLAYERS. */
  maxPlayers: 4,
  nickMax: 16,

  tickRate: 30,
  /** Снимок мира отправляется каждые N тиков (2 = 15 раз в секунду). */
  snapshotEvery: 2,

  playerRadius: 0.5,
  /** За сколько секунд герой набирает полную скорость и останавливается. Больше значения: больше инерции. */
  moveStartTime: 0.1,
  moveStopTime: 0.07,
  dashSpeed: 17,
  dashTime: 0.22,
  dodgeCooldown: 2.2,
  /** Множитель скорости, пока зажата базовая атака. */
  attackMoveMul: 0.68,

  reviveRadius: 2.6,
  reviveTime: 3,
  reviveHp: 0.4,

  /** Выбор улучшения: лимит времени и длительность защиты после выбора. */
  choiceTime: 12,
  choiceAfterShield: 1,
  levelStartShield: 3,

  portalRadius: 3,
  portalCountdown: 10,
  portalAllInDelay: 1.2,

  /** Сколько секунд за отключившимся игроком сохраняется место в забеге. */
  reconnectTime: 90,
  /** Сколько секунд стоящий, но отключившийся игрок не даёт засчитать поражение. */
  disconnectGrace: 15,

  xpBase: 34,
  xpPerLevel: 24,
  levelUpHeal: 0.25,

  /** Огненные спутники: расстояние от героя и скорость вращения (рад/с) */
  orbitRadius: 2.6,
  orbitSpeed: 2.8,

  orbChance: 0.12,
  orbHeal: 0.16,

  /** Усложнение за каждого игрока сверх первого. */
  coopCount: 0.4,
  coopHp: 0.32,
  coopBossHp: 0.9,
} as const;

export const xpForLevel = (level: number) => GAME.xpBase + GAME.xpPerLevel * (level - 1);
