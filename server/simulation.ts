import crypto from 'crypto';
import type { WebSocket } from 'ws';
import {
  addOrRefreshStatus,
  detonateArea,
  executeAbility,
  hasStatus,
  resolveAbilityImmediate,
  spawnLinearProjectile,
  type AbilitySlot,
  type AbilityWorldContext,
  type SimBeam,
  type SimPendingCast,
  type SimPlayer,
  type SimProjectile,
  type SimSummon,
  type SimZone,
} from './abilities.ts';
import { loadConfigs } from './configLoader.ts';
import { logEventsBatch, logMatch, logPlayerRound, type EventLogEntry } from './logger.ts';
import { BATTLE_SPELLS } from '../shared/spells.ts';
import type {
  AbilityStatusConfig,
  BattleSpellId,
  BotDifficulty,
  ChaosModifierId,
  CharacterConfig,
  CharacterId,
  CombatEventNotice,
  CustomMatchSettings,
  EmoteId,
  GameConfigsPayload,
  LobbyChatMessage,
  MapConfig,
  MedalTier,
  ModeId,
  PlayerSnapshot,
  PracticeAction,
  PracticeSettings,
  ProjectileSnapshot,
  RoomPlayerLobby,
  RoomStateSnapshot,
  RoomSummary,
  TeamId,
  WallState,
} from '../shared/types.ts';

const r2 = (n: number): number => Math.round(n * 100) / 100;

const EMOTE_LABELS: Record<EmoteId, string> = {
  gg: 'GG!',
  wp: 'Well Played!',
  laugh: 'HAHAHA!',
  taunt: 'Recall?',
  danger: 'Watch Out!',
  fire: 'ON FIRE!',
};

const TICK_HZ = 30;
const DT = 1 / TICK_HZ;
const ROUND_OVER_AUTO_SEC = 4.0;

const ALL_HEROES: CharacterId[] = [
  'garo',
  'bastion',
  'rex',
  'magna',
  'ember',
  'kestrel',
  'vex',
  'tala',
  'nyx',
  'orion',
  'boomer',
  'mira',
  'tesla',
  'fuse',
  'gale',
  'titan',
  'blaze',
  'kronos',
  'viper',
  'ghost',
  'solaris',
  'quake',
  'frost',
  'lumen',
  'bard',
];

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class GameRoom {
  public readonly code: string;
  public phase: RoomStateSnapshot['phase'] = 'lobby';
  public mode: ModeId;
  public mapId: string;
  public hostId: string;
  public players = new Map<string, SimPlayer>();

  private roundNumber = 1;
  private roundScores = { A: 0, B: 0 };
  private halfNumber = 1;
  private attackingTeam: 'A' | 'B' = 'A';
  private captureProgress = { A: 0, B: 0 };
  private halfTimes = { A: 0, B: 0 };
  private kills = { A: 0, B: 0 };
  private timeLeftSec = 90;
  private roundElapsedSec = 0;
  private roundOverTimer = 0;
  private attackerWaveTimer = 0;
  private activeModifier: ChaosModifierId = 'none';
  private modifierTimer = 30;
  private objTickAccumulator = 0;

  private walls: WallState[] = [];
  private projectiles: SimProjectile[] = [];
  private zones: SimZone[] = [];
  private summons: SimSummon[] = [];
  private beams: SimBeam[] = [];
  private pendingCasts: SimPendingCast[] = [];
  private transientEvents: CombatEventNotice[] = [];
  private pendingLogEvents: EventLogEntry[] = [];
  private currentMatchId = '';
  private roundWinner: string | null = null;
  private roundEndReason: string | null = null;
  private matchWinner: string | null = null;
  private firstBloodAwarded = false;
  private botCounter = 0;
  private projCounter = 0;
  private eventCounter = 0;
  private chatCounter = 0;
  private tickInterval: ReturnType<typeof setInterval> | null = null;

  // Snapshot delta optimization
  private wallsVersion = 1;
  private lastBroadcastWallsVersion = 0;
  private playersVersion = 1;
  private lastBroadcastPlayersVersion = 0;
  private lastBroadcastPhase: RoomStateSnapshot['phase'] = 'lobby';

  // Custom / Spectator / Practice state
  public customSettings: CustomMatchSettings = {
    maxPerTeam: 3,
    targetKills: 15,
    roundDurationSec: 180,
    botDifficulty: 'normal',
    simSpeed: 1,
    paused: false,
  };
  public practiceSettings: PracticeSettings = {
    zeroCooldown: false,
    infiniteAmmo: false,
    enemyActive: false,
    dps: 0,
    totalDamage: 0,
    dummyCount: 1,
  };
  private simSpeedAccum = 0;
  private chatMessages: LobbyChatMessage[] = [];
  private practiceHits: Array<{ t: number; dmg: number }> = [];
  private dummyLastHitAt = new Map<string, number>();

  constructor(code: string, hostId: string, mode: ModeId, mapId: string) {
    this.code = code;
    this.hostId = hostId;
    this.mode = mode;
    this.mapId = mapId;
    this.resetWallsFromMap();
  }

  public startLoop(): void {
    if (this.tickInterval) return;
    this.tickInterval = setInterval(() => this.tick(), 1000 / TICK_HZ);
  }

  public destroy(): void {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  private getConfigs(): GameConfigsPayload {
    return loadConfigs();
  }

  private getMap(): MapConfig {
    const cfgs = this.getConfigs();
    return cfgs.maps[this.mapId] ?? Object.values(cfgs.maps)[0];
  }

  private resetWallsFromMap(): void {
    const map = this.getMap();
    this.walls = map.walls.map((w) => ({
      ...w,
      hp: w.destructible ? w.maxHp : 9999,
      destroyed: false,
    }));
    this.wallsVersion++;
  }

  private createWorldContext(cfgs: GameConfigsPayload, map: MapConfig): AbilityWorldContext {
    return {
      configs: cfgs,
      map,
      players: this.players,
      walls: this.walls,
      projectiles: this.projectiles,
      zones: this.zones,
      summons: this.summons,
      beams: this.beams,
      pendingCasts: this.pendingCasts,
      roundElapsedSec: this.roundElapsedSec,
      currentMatchId: this.currentMatchId,
      damageMult: this.activeModifier === 'double_damage' ? 2 : 1,
      ricochetActive: this.activeModifier === 'ricochet',
      nextProjId: () => `proj_${++this.projCounter}`,
      nextEntityId: (prefix: string) => `${prefix}_${++this.eventCounter}`,
      pushEvent: (ev) => this.transientEvents.push(ev),
      pushLog: (entry) => this.pendingLogEvents.push(entry),
      applyDamage: (attacker, target, rawDmg, slot, abilityId, status, executeBonusMax) =>
        this.applyDamage(attacker, target, rawDmg, cfgs, slot, abilityId, status, executeBonusMax),
      applyHeal: (healer, target, amount) => this.applyHeal(healer, target, amount),
      resolveWalls: (player, radius) => this.resolvePlayerWallsAndBounds(player, radius, map),
    };
  }

  public addPlayer(
    id: string,
    name: string,
    character: CharacterId,
    ws: WebSocket | null,
    isBot = false,
    asSpectator = false,
    isDummy = false,
    battleSpell?: BattleSpellId,
  ): SimPlayer {
    const cfgs = this.getConfigs();
    const modeCfg = cfgs.modes[this.mode];
    const safeChar: CharacterId = cfgs.characters[character] ? character : 'garo';
    let team: TeamId = 'A';
    if (asSpectator) {
      team = 'SPEC';
    } else if (modeCfg.teams === 0) {
      team = 'FFA';
    } else if (isDummy) {
      team = 'B';
    } else {
      const countA = [...this.players.values()].filter((p) => !p.isSpectator && p.team === 'A').length;
      const countB = [...this.players.values()].filter((p) => !p.isSpectator && p.team === 'B').length;
      team = countA <= countB ? 'A' : 'B';
    }

    const charCfg = cfgs.characters[safeChar];
    const player: SimPlayer = {
      id,
      name: name.trim().slice(0, 18) || 'Player',
      isBot,
      isSpectator: asSpectator,
      isDummy,
      team,
      character: safeChar,
      ready: isBot || asSpectator,
      connected: true,
      ws,
      x: 0,
      z: 0,
      vx: 0,
      vz: 0,
      aimAngle: 0,
      hp: charCfg.maxHp,
      maxHp: charCfg.maxHp,
      ammo: charCfg.maxAmmo,
      maxAmmo: charCfg.maxAmmo,
      reloadTimer: 0,
      fireCooldown: 0,
      skillCooldown: 0,
      skillMaxCooldown: charCfg.skill.cooldown || 8,
      battleSpell: battleSpell && battleSpell in BATTLE_SPELLS ? battleSpell : 'flicker',
      spellCooldown: 0,
      spellMaxCooldown: BATTLE_SPELLS[battleSpell && battleSpell in BATTLE_SPELLS ? battleSpell : 'flicker'].cooldownSec,
      ultCharge: 0,
      ultCost: charCfg.ultCost,
      alive: true,
      respawnTimer: 0,
      inBush: false,
      charging: false,
      chargeSec: 0,
      prevFireHeld: false,
      burstQueue: [],
      shieldTimer: 0,
      shieldConeDeg: 120,
      dashTimer: 0,
      dashDirX: 0,
      dashDirZ: 0,
      dashSpeed: 16,
      dashDamage: 0,
      dashStatus: null,
      dashSlot: 'skill',
      dashAbilityId: '',
      dashHitIds: new Set(),
      statuses: [],
      lifestealRatio: 0,
      reflectRatio: 0,
      rangeMult: 1,
      fireRateMult: 1,
      input: { seq: 0, moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, fire: false, skill: false, ult: false },
      botStrafeDir: Math.random() > 0.5 ? 1 : -1,
      botStrafeTimer: 1.5,
      kills: 0,
      deaths: 0,
      assists: 0,
      damageDealt: 0,
      damageTaken: 0,
      healingDone: 0,
      killStreak: 0,
      multiKillCount: 0,
      multiKillTimer: 0,
      recentDamagers: new Map(),
      activeEmote: null,
      emoteCooldown: 0,
      medal: null,
      mvpBadge: undefined,
      shotsFired: 0,
      shotsHit: 0,
      skillUses: 0,
      skillHits: 0,
      ultUses: 0,
      ultHits: 0,
      ultDamage: 0,
      timeToFirstUltSec: null,
      timeAliveSec: 0,
    };
    this.players.set(id, player);
    this.playersVersion++;
    return player;
  }

  public setBattleSpell(playerId: string, spell: BattleSpellId): void {
    const p = this.players.get(playerId);
    if (!p || !(spell in BATTLE_SPELLS)) return;
    p.battleSpell = spell;
    p.spellMaxCooldown = BATTLE_SPELLS[spell].cooldownSec;
    p.spellCooldown = 0;
    this.playersVersion++;
  }

  public addChatMessage(senderId: string, text: string, isSystem = false): void {
    const clean = text.trim().slice(0, 180);
    if (!clean) return;
    const sender = this.players.get(senderId);
    this.chatMessages.push({
      id: `chat_${++this.chatCounter}`,
      senderId,
      senderName: isSystem ? 'System' : sender?.name ?? 'Player',
      team: isSystem ? 'SPEC' : sender?.team ?? 'A',
      text: clean,
      timestamp: Date.now(),
      isSystem,
    });
    if (this.chatMessages.length > 40) {
      this.chatMessages.splice(0, this.chatMessages.length - 40);
    }
  }

  public setSpectator(playerId: string, isSpectator: boolean): void {
    const p = this.players.get(playerId);
    if (!p || p.isBot || this.phase !== 'lobby') return;
    p.isSpectator = isSpectator;
    if (isSpectator) {
      p.team = 'SPEC';
      p.ready = true;
    } else {
      const modeCfg = this.getConfigs().modes[this.mode];
      if (modeCfg.teams === 0) {
        p.team = 'FFA';
      } else {
        const countA = [...this.players.values()].filter((x) => !x.isSpectator && x.team === 'A').length;
        const countB = [...this.players.values()].filter((x) => !x.isSpectator && x.team === 'B').length;
        p.team = countA <= countB ? 'A' : 'B';
      }
      p.ready = false;
    }
    this.playersVersion++;
    this.addChatMessage('sys', `${p.name} ${isSpectator ? 'moved to Spectators' : `joined Team ${p.team}`}.`, true);
  }

  public updateCustomSettings(
    partial: Partial<Pick<CustomMatchSettings, 'maxPerTeam' | 'targetKills' | 'roundDurationSec' | 'botDifficulty'>>,
  ): void {
    if (typeof partial.maxPerTeam === 'number') {
      this.customSettings.maxPerTeam = Math.max(1, Math.min(5, Math.round(partial.maxPerTeam)));
    }
    if (typeof partial.targetKills === 'number') {
      this.customSettings.targetKills = Math.max(5, Math.min(50, Math.round(partial.targetKills)));
    }
    if (typeof partial.roundDurationSec === 'number') {
      this.customSettings.roundDurationSec = Math.max(60, Math.min(600, Math.round(partial.roundDurationSec)));
    }
    if (partial.botDifficulty && ['easy', 'normal', 'hard'].includes(partial.botDifficulty)) {
      this.customSettings.botDifficulty = partial.botDifficulty as BotDifficulty;
    }
  }

  public setSimSpeed(speed: 1 | 1.5 | 2): void {
    if (speed === 1 || speed === 1.5 || speed === 2) {
      this.customSettings.simSpeed = speed;
    }
  }

  public togglePause(): void {
    this.customSettings.paused = !this.customSettings.paused;
  }

  public fillBots(): void {
    if (this.phase !== 'lobby') return;
    const cfgs = this.getConfigs();
    const modeCfg = cfgs.modes[this.mode];
    const usedHeroes = new Set([...this.players.values()].filter((p) => !p.isSpectator).map((p) => p.character));
    const pickHero = (): CharacterId => {
      const avail = ALL_HEROES.filter((h) => !usedHeroes.has(h));
      const pool = avail.length > 0 ? avail : ALL_HEROES;
      const picked = pool[Math.floor(Math.random() * pool.length)];
      usedHeroes.add(picked);
      return picked;
    };

    if (modeCfg.teams === 0) {
      while ([...this.players.values()].filter((p) => !p.isSpectator).length < modeCfg.maxPlayers) {
        this.addBot(undefined, pickHero());
      }
    } else {
      const perTeam =
        this.mode === 'custom'
          ? this.customSettings.maxPerTeam
          : Math.max(1, Math.floor(modeCfg.maxPlayers / 2));
      let countA = [...this.players.values()].filter((p) => !p.isSpectator && p.team === 'A').length;
      let countB = [...this.players.values()].filter((p) => !p.isSpectator && p.team === 'B').length;
      while (countA < perTeam) {
        this.addBot('A', pickHero());
        countA++;
      }
      while (countB < perTeam) {
        this.addBot('B', pickHero());
        countB++;
      }
    }
    this.playersVersion++;
    this.addChatMessage('sys', 'Empty slots filled with bots.', true);
  }

  public swapSides(): void {
    if (this.phase !== 'lobby') return;
    for (const p of this.players.values()) {
      if (p.isSpectator) continue;
      if (p.team === 'A') p.team = 'B';
      else if (p.team === 'B') p.team = 'A';
    }
    this.playersVersion++;
    this.addChatMessage('sys', 'Teams swapped sides.', true);
  }

  public handlePracticeAction(playerId: string, action: PracticeAction): void {
    if (this.mode !== 'practice') return;
    const player = this.players.get(playerId);
    if (!player || player.isSpectator) return;
    const cfgs = this.getConfigs();

    if (action.kind === 'full_heal') {
      player.hp = player.maxHp;
      player.alive = true;
      player.statuses = [];
    } else if (action.kind === 'fill_ult') {
      player.ultCharge = player.ultCost;
    } else if (action.kind === 'switch_hero') {
      if (!cfgs.characters[action.character]) return;
      const cc = cfgs.characters[action.character];
      player.character = action.character;
      player.maxHp = cc.maxHp;
      player.hp = cc.maxHp;
      player.maxAmmo = cc.maxAmmo;
      player.ammo = cc.maxAmmo;
      player.reloadTimer = 0;
      player.fireCooldown = 0;
      player.skillCooldown = 0;
      player.skillMaxCooldown = cc.skill.cooldown || 8;
      player.ultCost = cc.ultCost;
      player.ultCharge = Math.min(player.ultCharge, cc.ultCost);
      player.charging = false;
      player.chargeSec = 0;
      player.burstQueue = [];
      player.statuses = [];
      this.playersVersion++;
    } else if (action.kind === 'toggle_zero_cd') {
      this.practiceSettings.zeroCooldown = !this.practiceSettings.zeroCooldown;
      if (this.practiceSettings.zeroCooldown) player.skillCooldown = 0;
    } else if (action.kind === 'toggle_inf_ammo') {
      this.practiceSettings.infiniteAmmo = !this.practiceSettings.infiniteAmmo;
      if (this.practiceSettings.infiniteAmmo) player.ammo = player.maxAmmo;
    } else if (action.kind === 'toggle_dummy_attack') {
      this.practiceSettings.enemyActive = !this.practiceSettings.enemyActive;
    } else if (action.kind === 'reset_dps') {
      this.practiceHits = [];
      this.practiceSettings.totalDamage = 0;
      this.practiceSettings.dps = 0;
    } else if (action.kind === 'spawn_dummy') {
      const dummies = [...this.players.values()].filter((p) => p.isDummy);
      if (dummies.length >= 3) return;
      const idx = dummies.length;
      const dummyId = `dummy_${this.code}_${++this.botCounter}`;
      const d = this.addPlayer(dummyId, `Target Dummy ${idx + 1}`, 'bastion', null, true, false, true);
      d.team = 'B';
      d.maxHp = 1000;
      d.hp = 1000;
      d.x = 2.5 + idx * 1.4;
      d.z = idx === 1 ? -3.0 : 3.0;
      d.aimAngle = Math.PI;
      this.practiceSettings.dummyCount = dummies.length + 1;
      this.playersVersion++;
    }
  }

  public triggerEmote(playerId: string, emoteId: EmoteId): void {
    const player = this.players.get(playerId);
    if (!player || !EMOTE_LABELS[emoteId]) return;
    if (player.emoteCooldown > 0) return;
    player.emoteCooldown = 1.8;
    player.activeEmote = {
      id: `emo_${++this.eventCounter}`,
      emoteId,
      label: EMOTE_LABELS[emoteId],
      timeLeft: 2.3,
    };
    this.transientEvents.push({
      id: `ev_${++this.eventCounter}`,
      kind: 'emote',
      actorId: player.id,
      x: player.x,
      z: player.z,
      text: EMOTE_LABELS[emoteId],
      color: this.getConfigs().characters[player.character]?.color ?? '#fbbf24',
    });
  }

  public addBot(team?: TeamId, character?: CharacterId): SimPlayer | null {
    const modeCfg = this.getConfigs().modes[this.mode];
    const activeCount = [...this.players.values()].filter((p) => !p.isSpectator).length;
    if (activeCount >= modeCfg.maxPlayers) return null;
    this.botCounter++;
    const chosenChar = character ?? ALL_HEROES[(this.botCounter * 3 - 1) % ALL_HEROES.length];
    const botId = `bot_${this.code}_${this.botCounter}`;
    const botNames = [
      'Apex Bot',
      'Valkyrie Bot',
      'Mortar Bot',
      'Raptor Bot',
      'Cipher Bot',
      'Titan Bot',
      'Nova Bot',
      'Krono Bot',
      'Aegis Bot',
      'Pulse Bot',
    ];
    const bot = this.addPlayer(botId, botNames[(this.botCounter - 1) % botNames.length], chosenChar, null, true, false, false);
    if (team && modeCfg.teams > 0 && (team === 'A' || team === 'B')) {
      bot.team = team;
    }
    this.playersVersion++;
    return bot;
  }

  public removePlayer(id: string): void {
    this.players.delete(id);
    this.playersVersion++;
    if (this.hostId === id) {
      const nextHuman = [...this.players.values()].find((p) => !p.isBot && p.connected);
      if (nextHuman) {
        this.hostId = nextHuman.id;
      }
    }
  }

  public hasHumansConnected(): boolean {
    return [...this.players.values()].some((p) => !p.isBot && p.connected);
  }

  public markPlayersDirty(): void {
    this.playersVersion++;
  }

  public rebalanceTeamsForMode(): void {
    const modeCfg = this.getConfigs().modes[this.mode];
    const list = [...this.players.values()].filter((p) => !p.isSpectator);
    if (modeCfg.teams === 0) {
      list.forEach((p) => {
        p.team = 'FFA';
      });
    } else {
      list.forEach((p, idx) => {
        p.team = idx % 2 === 0 ? 'A' : 'B';
      });
    }
    this.playersVersion++;
  }

  public startMatch(): { ok: boolean; error?: string } {
    const cfgs = this.getConfigs();
    const modeCfg = cfgs.modes[this.mode];

    if (this.mode === 'practice') {
      // Remove old dummies and create a fresh regenerating dummy
      for (const [id, p] of this.players.entries()) {
        if (p.isDummy || p.isBot) this.players.delete(id);
      }
      const human = [...this.players.values()].find((p) => !p.isBot && !p.isSpectator);
      if (!human) {
        return { ok: false, error: 'Need a player slot to enter Practice Arena.' };
      }
      human.team = 'A';
      human.isSpectator = false;
      const dummyId = `dummy_${this.code}_${++this.botCounter}`;
      const dummy = this.addPlayer(dummyId, 'Target Dummy 1', 'bastion', null, true, false, true);
      dummy.team = 'B';
      dummy.maxHp = 1000;
      dummy.hp = 1000;
      this.practiceSettings = {
        zeroCooldown: false,
        infiniteAmmo: false,
        enemyActive: false,
        dps: 0,
        totalDamage: 0,
        dummyCount: 1,
      };
      this.practiceHits = [];
      this.dummyLastHitAt.clear();
      this.playersVersion++;
      this.roundNumber = 1;
      this.matchWinner = null;
      this.startRound();
      return { ok: true };
    }

    const combatants = [...this.players.values()].filter((p) => !p.isSpectator);
    if (combatants.length < modeCfg.minPlayers) {
      return {
        ok: false,
        error: `Need at least ${modeCfg.minPlayers} active combatants (or click Fill Bots) to start ${modeCfg.name}.`,
      };
    }
    if (modeCfg.teams === 2) {
      const aCount = combatants.filter((p) => p.team === 'A').length;
      const bCount = combatants.filter((p) => p.team === 'B').length;
      if (aCount === 0 || bCount === 0) {
        this.rebalanceTeamsForMode();
      }
    }

    this.customSettings.paused = false;
    this.customSettings.simSpeed = 1;
    this.roundNumber = 1;
    this.roundScores = { A: 0, B: 0 };
    this.halfNumber = 1;
    this.attackingTeam = 'A';
    this.captureProgress = { A: 0, B: 0 };
    this.halfTimes = { A: 0, B: 0 };
    this.matchWinner = null;
    this.startRound();
    return { ok: true };
  }

  public startRound(): void {
    const cfgs = this.getConfigs();
    const modeCfg = cfgs.modes[this.mode];

    this.phase = 'playing';
    this.currentMatchId = `m_${this.code}_r${this.roundNumber}_${crypto.randomBytes(2).toString('hex')}`;
    this.kills = { A: 0, B: 0 };
    this.timeLeftSec = this.mode === 'custom' ? this.customSettings.roundDurationSec : modeCfg.roundDurationSec;
    this.roundElapsedSec = 0;
    this.roundOverTimer = 0;
    this.attackerWaveTimer = modeCfg.attackerRespawnWaveSec || 8;
    this.objTickAccumulator = 0;
    this.roundWinner = null;
    this.roundEndReason = null;
    this.firstBloodAwarded = false;
    this.projectiles = [];
    this.zones = [];
    this.summons = [];
    this.beams = [];
    this.pendingCasts = [];
    this.transientEvents = [];
    this.pendingLogEvents = [];
    this.resetWallsFromMap();

    if (this.mode === 'chaos' && modeCfg.modifiers && modeCfg.modifiers.length > 0) {
      this.activeModifier = 'none';
      this.modifierTimer = modeCfg.modifierIntervalSec || 30;
    } else {
      this.activeModifier = 'none';
      this.modifierTimer = 0;
    }

    const combatants = [...this.players.values()].filter((p) => !p.isSpectator);
    const teamAPlayers = combatants.filter((p) => p.team === 'A');
    const teamBPlayers = combatants.filter((p) => p.team === 'B');

    combatants.forEach((p, idx) => {
      const charCfg = cfgs.characters[p.character];
      p.maxHp = p.isDummy ? 1000 : charCfg.maxHp;
      p.hp = p.maxHp;
      p.ammo = charCfg.maxAmmo;
      p.maxAmmo = charCfg.maxAmmo;
      p.reloadTimer = 0;
      p.fireCooldown = 0;
      p.skillCooldown = 0;
      p.skillMaxCooldown = charCfg.skill.cooldown || 8;
      p.spellCooldown = 0;
      p.spellMaxCooldown = BATTLE_SPELLS[p.battleSpell ?? 'flicker'].cooldownSec;
      p.ultCharge = 0;
      p.ultCost = charCfg.ultCost;
      p.alive = true;
      p.respawnTimer = 0;
      p.vx = 0;
      p.vz = 0;
      p.charging = false;
      p.chargeSec = 0;
      p.prevFireHeld = false;
      p.burstQueue = [];
      p.shieldTimer = 0;
      p.dashTimer = 0;
      p.dashHitIds.clear();
      p.statuses = [];
      p.lifestealRatio = 0;
      p.reflectRatio = 0;
      p.rangeMult = 1;
      p.fireRateMult = 1;
      p.kills = 0;
      p.deaths = 0;
      p.assists = 0;
      p.damageDealt = 0;
      p.damageTaken = 0;
      p.healingDone = 0;
      p.killStreak = 0;
      p.multiKillCount = 0;
      p.multiKillTimer = 0;
      p.recentDamagers.clear();
      p.activeEmote = null;
      p.emoteCooldown = 0;
      p.medal = null;
      p.mvpBadge = undefined;
      p.shotsFired = 0;
      p.shotsHit = 0;
      p.skillUses = 0;
      p.skillHits = 0;
      p.ultUses = 0;
      p.ultHits = 0;
      p.ultDamage = 0;
      p.timeToFirstUltSec = null;
      p.timeAliveSec = 0;

      if (p.isDummy) {
        p.x = 2.5;
        p.z = 0;
        p.aimAngle = Math.PI;
      } else if (this.mode === 'practice') {
        p.x = -3.5;
        p.z = 0;
        p.aimAngle = 0;
      } else {
        const spawn = this.getSpawnPos(
          p,
          p.team === 'A'
            ? teamAPlayers.indexOf(p)
            : p.team === 'B'
              ? teamBPlayers.indexOf(p)
              : idx,
        );
        p.x = spawn.x;
        p.z = spawn.z;
        p.aimAngle = p.team === 'B' ? Math.PI : 0;
      }
    });
    this.playersVersion++;
  }

  private getSpawnPos(player: SimPlayer, slotIdx: number): { x: number; z: number } {
    const map = this.getMap();
    if (player.team === 'A') {
      return map.spawns.teamA[Math.abs(slotIdx) % map.spawns.teamA.length];
    }
    if (player.team === 'B') {
      return map.spawns.teamB[Math.abs(slotIdx) % map.spawns.teamB.length];
    }
    return map.spawns.ffa[Math.abs(slotIdx) % map.spawns.ffa.length];
  }

  public advanceRoundOrReturn(): void {
    if (this.phase === 'round_over') {
      if (this.mode === 'attack_defend') {
        this.halfNumber = 2;
        this.attackingTeam = 'B';
      }
      this.roundNumber++;
      this.startRound();
    } else if (this.phase === 'match_over') {
      this.returnToLobby();
    }
  }

  public returnToLobby(): void {
    this.phase = 'lobby';
    this.projectiles = [];
    this.zones = [];
    this.summons = [];
    this.beams = [];
    this.pendingCasts = [];
    this.transientEvents = [];
    this.resetWallsFromMap();
    this.players.forEach((p) => {
      if (!p.isBot && !p.isSpectator) p.ready = false;
    });
    this.customSettings.paused = false;
    this.customSettings.simSpeed = 1;
    this.playersVersion++;
  }

  private tick(): void {
    if (this.phase === 'round_over') {
      this.roundOverTimer -= DT;
      if (this.roundOverTimer <= 0) {
        this.advanceRoundOrReturn();
      }
      this.broadcastState();
      return;
    }

    if (this.phase !== 'playing') {
      return;
    }

    if (this.customSettings.paused) {
      this.broadcastState();
      return;
    }

    const speed = this.mode === 'custom' ? this.customSettings.simSpeed : 1;
    this.simSpeedAccum += speed;
    const steps = Math.min(2, Math.floor(this.simSpeedAccum));
    this.simSpeedAccum -= steps;

    this.transientEvents = [];
    for (let s = 0; s < steps; s++) {
      if (this.phase !== 'playing') break;
      this.stepSimulation();
    }
    this.broadcastState();
  }

  private stepSimulation(): void {
    const cfgs = this.getConfigs();
    const modeCfg = cfgs.modes[this.mode];
    const map = this.getMap();
    const worldCtx = this.createWorldContext(cfgs, map);

    this.roundElapsedSec += DT;
    if (this.mode !== 'practice') {
      this.timeLeftSec = Math.max(0, this.timeLeftSec - DT);
    }

    // Practice DPS rolling 3s window update
    if (this.mode === 'practice') {
      const cutoff = this.roundElapsedSec - 3.0;
      while (this.practiceHits.length > 0 && this.practiceHits[0].t < cutoff) {
        this.practiceHits.shift();
      }
      const sum3s = this.practiceHits.reduce((s, h) => s + h.dmg, 0);
      this.practiceSettings.dps = Math.round(sum3s / 3.0);
    }

    // Chaos mutators
    if (this.mode === 'chaos' && modeCfg.modifiers && modeCfg.modifiers.length > 0) {
      this.modifierTimer -= DT;
      if (this.modifierTimer <= 0) {
        this.modifierTimer = modeCfg.modifierIntervalSec || 30;
        const pool = modeCfg.modifiers.filter((m) => m !== this.activeModifier);
        const nextMod = pool[Math.floor(Math.random() * pool.length)] ?? modeCfg.modifiers[0];
        this.activeModifier = nextMod;
        if (nextMod === 'destructible_walls') {
          this.walls.forEach((w) => {
            if (!w.destructible && !w.destroyed) {
              w.destructible = true;
              w.maxHp = 100;
              w.hp = 100;
            }
          });
        }
        this.transientEvents.push({
          id: `ev_${++this.eventCounter}`,
          kind: 'modifier',
          x: 0,
          z: 0,
          text: nextMod,
        });
        this.pendingLogEvents.push({
          configVersion: cfgs.configVersion,
          matchId: this.currentMatchId,
          tSec: this.roundElapsedSec,
          eventType: 'modifier',
          abilityId: nextMod,
          actorId: 'arena',
          targetId: 'all',
          value: nextMod,
          posX: 0,
          posZ: 0,
        });
      }
    }

    // Attack & Defend wave timer
    let triggerAttackerWave = false;
    if (this.mode === 'attack_defend') {
      this.attackerWaveTimer -= DT;
      if (this.attackerWaveTimer <= 0) {
        this.attackerWaveTimer = modeCfg.attackerRespawnWaveSec || 8;
        triggerAttackerWave = true;
      }
    }

    // Update players & bots (skip spectators!)
    let slotCounter = 0;
    for (const player of this.players.values()) {
      if (player.isSpectator) continue;
      slotCounter++;
      if (player.emoteCooldown > 0) player.emoteCooldown = Math.max(0, player.emoteCooldown - DT);
      if (player.activeEmote) {
        player.activeEmote.timeLeft -= DT;
        if (player.activeEmote.timeLeft <= 0) player.activeEmote = null;
      }
      if (player.multiKillTimer > 0) {
        player.multiKillTimer = Math.max(0, player.multiKillTimer - DT);
        if (player.multiKillTimer <= 0) player.multiKillCount = 0;
      }

      if (player.isDummy && player.alive && player.hp < player.maxHp) {
        const lastHit = this.dummyLastHitAt.get(player.id) ?? -10;
        if (this.roundElapsedSec - lastHit >= 2.5) {
          player.hp = Math.min(player.maxHp, player.hp + 180 * DT);
        }
      }

      if (!player.alive) {
        player.vx = 0;
        player.vz = 0;
        if (modeCfg.respawnSec > 0 || this.mode === 'attack_defend') {
          if (this.mode === 'attack_defend') {
            if (player.team === this.attackingTeam) {
              player.respawnTimer = this.attackerWaveTimer;
              if (triggerAttackerWave) {
                this.respawnPlayer(player, slotCounter, cfgs);
              }
            } else {
              player.respawnTimer -= DT;
              if (player.respawnTimer <= 0) {
                this.respawnPlayer(player, slotCounter, cfgs);
              }
            }
          } else {
            player.respawnTimer -= DT;
            if (player.respawnTimer <= 0) {
              this.respawnPlayer(player, slotCounter, cfgs);
            }
          }
        }
        continue;
      }

      player.timeAliveSec += DT;

      if (player.isDummy) {
        if (this.practiceSettings.enemyActive) {
          this.runBotAI(player, cfgs, map);
        } else {
          player.input = { seq: player.input.seq + 1, moveX: 0, moveZ: 0, aimX: player.x - 3, aimZ: player.z, fire: false, skill: false, ult: false };
        }
      } else if (player.isBot) {
        this.runBotAI(player, cfgs, map);
      }

      const charCfg = cfgs.characters[player.character];
      this.stepPlayer(player, charCfg, cfgs, map, worldCtx);
    }

    // Player vs player separation
    const aliveList = [...this.players.values()].filter((p) => p.alive && !p.isSpectator);
    for (let i = 0; i < aliveList.length; i++) {
      for (let j = i + 1; j < aliveList.length; j++) {
        const a = aliveList[i];
        const b = aliveList[j];
        const ra = cfgs.characters[a.character].radius;
        const rb = cfgs.characters[b.character].radius;
        const minDist = ra + rb;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const distSq = dx * dx + dz * dz;
        if (distSq > 0.0001 && distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq);
          const overlap = (minDist - dist) * 0.5;
          const nx = dx / dist;
          const nz = dz / dist;
          a.x -= nx * overlap;
          a.z -= nz * overlap;
          b.x += nx * overlap;
          b.z += nz * overlap;
        }
      }
    }

    // Bush containment check
    for (const p of aliveList) {
      p.inBush = map.bushes.some(
        (b) => Math.abs(p.x - b.x) <= b.w * 0.5 && Math.abs(p.z - b.z) <= b.d * 0.5,
      );
    }

    // Step pending telegraphed casts
    this.stepPendingCasts(worldCtx, cfgs);

    // Step projectiles
    this.stepProjectiles(worldCtx, cfgs, map);

    // Step active zones, summons, beams
    this.stepZones(worldCtx, cfgs, map);
    this.stepSummons(worldCtx, cfgs);
    this.stepBeams(worldCtx, cfgs);

    // Attack & Defend objective zone check
    if (this.mode === 'attack_defend') {
      const obj = map.objective;
      let attackersIn = 0;
      let defendersIn = 0;
      for (const p of aliveList) {
        const dSq = (p.x - obj.x) ** 2 + (p.z - obj.z) ** 2;
        if (dSq <= obj.radius * obj.radius) {
          if (p.team === this.attackingTeam) attackersIn++;
          else defendersIn++;
        }
      }
      if (attackersIn > 0 && defendersIn === 0) {
        this.captureProgress[this.attackingTeam] = Math.min(
          modeCfg.targetCaptureSec,
          this.captureProgress[this.attackingTeam] + DT,
        );
        this.objTickAccumulator += DT;
        if (this.objTickAccumulator >= 1.0) {
          this.objTickAccumulator -= 1.0;
          this.pendingLogEvents.push({
            configVersion: cfgs.configVersion,
            matchId: this.currentMatchId,
            tSec: this.roundElapsedSec,
            eventType: 'objective_tick',
            abilityId: 'objective_zone',
            actorId: `team_${this.attackingTeam}`,
            targetId: 'zone',
            value: this.captureProgress[this.attackingTeam].toFixed(1),
            posX: obj.x,
            posZ: obj.z,
          });
        }
      }
    }

    if (this.pendingLogEvents.length > 0) {
      if (this.mode !== 'practice') {
        logEventsBatch(this.pendingLogEvents);
      }
      this.pendingLogEvents = [];
    }

    this.evaluateEndConditions(cfgs);
  }

  private respawnPlayer(player: SimPlayer, slotIdx: number, cfgs: GameConfigsPayload): void {
    const charCfg = cfgs.characters[player.character];
    const spawn = player.isDummy ? { x: 2.5, z: 0 } : this.getSpawnPos(player, slotIdx);
    player.alive = true;
    player.maxHp = player.isDummy ? 1000 : charCfg.maxHp;
    player.hp = player.maxHp;
    player.ammo = charCfg.maxAmmo;
    player.reloadTimer = 0;
    player.dashTimer = 0;
    player.shieldTimer = 0;
    player.charging = false;
    player.chargeSec = 0;
    player.burstQueue = [];
    player.statuses = [];
    player.lifestealRatio = 0;
    player.reflectRatio = 0;
    player.rangeMult = 1;
    player.fireRateMult = 1;
    player.x = spawn.x;
    player.z = spawn.z;
    player.respawnTimer = 0;
    this.pendingLogEvents.push({
      configVersion: cfgs.configVersion,
      matchId: this.currentMatchId,
      tSec: this.roundElapsedSec,
      eventType: 'respawn',
      abilityId: 'respawn',
      actorId: player.id,
      targetId: player.team,
      value: 1,
      posX: player.x,
      posZ: player.z,
    });
  }

  private castBattleSpell(
    player: SimPlayer,
    charCfg: CharacterConfig,
    cfgs: GameConfigsPayload,
    map: MapConfig,
  ): void {
    const spellId = player.battleSpell ?? 'flicker';
    const meta = BATTLE_SPELLS[spellId] ?? BATTLE_SPELLS.flicker;
    player.spellCooldown = meta.cooldownSec;
    player.spellMaxCooldown = meta.cooldownSec;

    if (spellId === 'flicker') {
      let dirX = Math.cos(player.aimAngle);
      let dirZ = Math.sin(player.aimAngle);
      if (Math.hypot(player.input.moveX, player.input.moveZ) > 0.2) {
        const l = Math.hypot(player.input.moveX, player.input.moveZ);
        dirX = player.input.moveX / l;
        dirZ = player.input.moveZ / l;
      }
      player.x += dirX * meta.range;
      player.z += dirZ * meta.range;
      this.resolvePlayerWallsAndBounds(player, charCfg.radius, map);
      this.transientEvents.push({
        id: `ev_${++this.eventCounter}`,
        kind: 'dash',
        x: player.x,
        z: player.z,
        color: meta.color,
        text: 'FLICKER',
      });
    } else if (spellId === 'sprint') {
      addOrRefreshStatus(player, { kind: 'haste', duration: meta.durationSec, value: 0.55 }, player.id);
      this.transientEvents.push({
        id: `ev_${++this.eventCounter}`,
        kind: 'cast',
        x: player.x,
        z: player.z,
        color: meta.color,
        actorId: player.id,
        text: 'SPRINT',
      });
    } else if (spellId === 'execute') {
      let bestTarget: SimPlayer | null = null;
      let bestDist = meta.range;
      for (const t of this.players.values()) {
        if (!t.alive || t.isSpectator || t.id === player.id) continue;
        if (player.team !== 'FFA' && t.team === player.team) continue;
        const d = Math.hypot(t.x - player.x, t.z - player.z);
        if (d <= bestDist) {
          bestDist = d;
          bestTarget = t;
        }
      }
      if (bestTarget) {
        const missingRatio = 1 - Math.max(0, Math.min(1, bestTarget.hp / Math.max(1, bestTarget.maxHp)));
        const dmg = Math.round(28 + missingRatio * 34);
        this.applyDamage(player, bestTarget, dmg, cfgs, 'skill', 'spell_execute', null);
        this.transientEvents.push({
          id: `ev_${++this.eventCounter}`,
          kind: 'slash',
          x: bestTarget.x,
          z: bestTarget.z,
          color: meta.color,
          value: dmg,
          text: 'EXECUTE',
        });
      } else {
        player.spellCooldown = 2.0; // Refund cooldown if no enemy in range
      }
    } else if (spellId === 'revitalize') {
      const instant = 32;
      player.hp = Math.min(player.maxHp, player.hp + instant);
      player.healingDone += instant;
      this.zones.push({
        id: `zone_${++this.eventCounter}`,
        ownerId: player.id,
        team: player.team,
        slot: 'skill',
        abilityId: 'spell_revitalize',
        kind: 'heal',
        x: player.x,
        z: player.z,
        vx: 0,
        vz: 0,
        radius: meta.range,
        color: meta.color,
        timeLeft: meta.durationSec,
        tickInterval: 0.5,
        tickAccum: 0,
        damage: 0,
        heal: 9,
        status: null,
        followOwner: false,
      });
      this.transientEvents.push({
        id: `ev_${++this.eventCounter}`,
        kind: 'heal',
        x: player.x,
        z: player.z,
        color: meta.color,
        value: instant,
      });
    } else if (spellId === 'aegis') {
      player.shieldTimer = Math.max(player.shieldTimer, meta.durationSec);
      player.shieldConeDeg = 160;
      addOrRefreshStatus(player, { kind: 'haste', duration: meta.durationSec, value: 0.15 }, player.id);
      this.transientEvents.push({
        id: `ev_${++this.eventCounter}`,
        kind: 'cast',
        x: player.x,
        z: player.z,
        color: meta.color,
        actorId: player.id,
        text: 'AEGIS',
      });
    } else if (spellId === 'vengeance') {
      addOrRefreshStatus(player, { kind: 'thorn', duration: meta.durationSec, value: 0.45 }, player.id);
      player.reflectRatio = Math.max(player.reflectRatio, 0.45);
      addOrRefreshStatus(player, { kind: 'haste', duration: meta.durationSec, value: 0.12 }, player.id);
      this.transientEvents.push({
        id: `ev_${++this.eventCounter}`,
        kind: 'cast',
        x: player.x,
        z: player.z,
        color: meta.color,
        actorId: player.id,
        text: 'VENGEANCE',
      });
    }
  }

  private stepPlayer(
    player: SimPlayer,
    charCfg: CharacterConfig,
    cfgs: GameConfigsPayload,
    map: MapConfig,
    worldCtx: AbilityWorldContext,
  ): void {
    // Update active status effects
    let speedMult = this.activeModifier === 'speed_boost' ? 1.5 : 1.0;
    let stunned = false;
    let hasUnstoppable = false;
    let hasThorn = false;
    let hasScope = false;
    let hasBulletStorm = false;
    let hasHaste = false;
    let hasteVal = 0;
    let fireRateBonus = 1;

    for (let i = player.statuses.length - 1; i >= 0; i--) {
      const st = player.statuses[i];
      st.timeLeft -= DT;
      if (st.timeLeft <= 0) {
        player.statuses.splice(i, 1);
        continue;
      }
      if (st.kind === 'stun') stunned = true;
      if (st.kind === 'slow' || st.kind === 'vortex') {
        if (!hasHaste) speedMult *= Math.max(0.25, 1 - st.value);
      }
      if (st.kind === 'haste') {
        hasHaste = true;
        hasteVal = Math.max(hasteVal, st.value || 0.3);
        speedMult *= 1 + hasteVal;
        if (charCfg.skill.fire_rate_mult && charCfg.skill.fire_rate_mult > 1) {
          fireRateBonus = Math.max(fireRateBonus, charCfg.skill.fire_rate_mult);
        }
      }
      if (st.kind === 'scope') {
        hasScope = true;
        speedMult *= Math.max(0.3, 1 - st.value);
      }
      if (st.kind === 'unstoppable') {
        hasUnstoppable = true;
        speedMult *= charCfg.ultimate.speed_mult ?? 1.2;
      }
      if (st.kind === 'thorn') hasThorn = true;
      if (st.kind === 'bullet_storm') hasBulletStorm = true;
      if (st.kind === 'burn') {
        st.tickAccum += DT;
        if (st.tickAccum >= 0.5) {
          st.tickAccum -= 0.5;
          const burnSrc = this.players.get(st.sourceId);
          this.applyDamage(burnSrc, player, (st.value || 5) * 0.5, cfgs, 'attack', 'burn_dot', null);
          if (!player.alive) return;
        }
      }
    }

    if (!hasUnstoppable) player.lifestealRatio = 0;
    if (!hasThorn) player.reflectRatio = 0;
    if (!hasScope) player.rangeMult = 1;
    player.fireRateMult = Math.max(
      hasBulletStorm ? charCfg.ultimate.fire_rate_mult ?? 2.4 : 1,
      fireRateBonus,
    );

    // Cooldowns & shield timer
    if (this.mode === 'practice' && this.practiceSettings.zeroCooldown && !player.isDummy) {
      player.skillCooldown = 0;
      player.spellCooldown = 0;
    } else {
      if (player.skillCooldown > 0) player.skillCooldown = Math.max(0, player.skillCooldown - DT);
      if (player.spellCooldown > 0) player.spellCooldown = Math.max(0, player.spellCooldown - DT);
    }
    if (player.fireCooldown > 0) player.fireCooldown = Math.max(0, player.fireCooldown - DT);
    if (player.shieldTimer > 0) player.shieldTimer = Math.max(0, player.shieldTimer - DT);

    // Reload
    if (
      this.activeModifier === 'infinite_ammo' ||
      hasBulletStorm ||
      (this.mode === 'practice' && this.practiceSettings.infiniteAmmo && !player.isDummy)
    ) {
      player.ammo = charCfg.maxAmmo;
      player.reloadTimer = 0;
    } else if (player.ammo < charCfg.maxAmmo && !player.charging) {
      player.reloadTimer += DT;
      if (player.reloadTimer >= charCfg.reloadSec) {
        player.reloadTimer -= charCfg.reloadSec;
        player.ammo++;
        if (player.ammo >= charCfg.maxAmmo) player.reloadTimer = 0;
      }
    }

    // Burst fire queue (Vex)
    for (let i = player.burstQueue.length - 1; i >= 0; i--) {
      const b = player.burstQueue[i];
      b.delay -= DT;
      if (b.delay <= 0) {
        player.burstQueue.splice(i, 1);
        spawnLinearProjectile(worldCtx, player, charCfg, b.cfg, b.slot, b.angle, {
          kind: 'bolt',
          bounces: (b.cfg.bounces ?? 0) + (this.activeModifier === 'ricochet' ? 1 : 0),
          range: b.cfg.range * player.rangeMult,
        });
      }
    }

    // Dash override
    if (player.dashTimer > 0) {
      player.dashTimer = Math.max(0, player.dashTimer - DT);
      player.vx = player.dashDirX * player.dashSpeed;
      player.vz = player.dashDirZ * player.dashSpeed;
      player.x += player.vx * DT;
      player.z += player.vz * DT;
      this.resolvePlayerWallsAndBounds(player, charCfg.radius, map);

      if (player.dashDamage > 0) {
        for (const target of this.players.values()) {
          if (!target.alive || target.isSpectator || target.id === player.id) continue;
          if (player.team !== 'FFA' && target.team === player.team) continue;
          if (player.dashHitIds.has(target.id)) continue;
          const tr = cfgs.characters[target.character].radius;
          const dx = target.x - player.x;
          const dz = target.z - player.z;
          const distSq = dx * dx + dz * dz;
          if (distSq <= (charCfg.radius + tr + 0.25) ** 2) {
            player.dashHitIds.add(target.id);
            if (
              player.dashStatus?.kind === 'knockback' &&
              !hasStatus(target, 'unstoppable') &&
              !hasStatus(target, 'invuln')
            ) {
              const kb = player.dashStatus.value ?? 5.5;
              const dist = Math.max(0.01, Math.sqrt(distSq));
              target.x += (dx / dist) * kb * 0.45;
              target.z += (dz / dist) * kb * 0.45;
              this.resolvePlayerWallsAndBounds(target, tr, map);
            }
            const dmgMult = this.activeModifier === 'double_damage' ? 2 : 1;
            this.applyDamage(
              player,
              target,
              player.dashDamage * dmgMult,
              cfgs,
              player.dashSlot,
              player.dashAbilityId,
              player.dashStatus,
            );
            this.transientEvents.push({
              id: `ev_${++this.eventCounter}`,
              kind: 'dash',
              x: target.x,
              z: target.z,
              color: charCfg.color,
            });
          }
        }
      }
      return;
    }

    if (stunned) {
      player.vx = 0;
      player.vz = 0;
      player.charging = false;
      player.chargeSec = 0;
      player.prevFireHeld = false;
      return;
    }

    // Normal WASD movement
    let mx = player.input.moveX;
    let mz = player.input.moveZ;
    const len = Math.hypot(mx, mz);
    if (len > 1) {
      mx /= len;
      mz /= len;
    }
    const speed = charCfg.moveSpeed * speedMult;
    player.vx = mx * speed;
    player.vz = mz * speed;
    player.x += player.vx * DT;
    player.z += player.vz * DT;
    this.resolvePlayerWallsAndBounds(player, charCfg.radius, map);

    // Aim angle
    const dxAim = player.input.aimX - player.x;
    const dzAim = player.input.aimZ - player.z;
    if (Math.hypot(dxAim, dzAim) > 0.05) {
      player.aimAngle = Math.atan2(dzAim, dxAim);
    }

    // Ultimate activation (Spacebar)
    if (player.input.ult && player.ultCharge >= charCfg.ultCost) {
      player.ultCharge = 0;
      player.charging = false;
      player.chargeSec = 0;
      executeAbility(
        worldCtx,
        player,
        charCfg,
        charCfg.ultimate,
        'ultimate',
        player.input.aimX,
        player.input.aimZ,
      );
      return;
    }

    // Battle Spell activation (F / Shift / Mobile Spell Button)
    if (player.input.spell && player.spellCooldown <= 0) {
      this.castBattleSpell(player, charCfg, cfgs, map);
    }

    // Skill activation (Q / Right-Click)
    if (player.input.skill && player.skillCooldown <= 0) {
      player.skillCooldown = charCfg.skill.cooldown || 8;
      player.skillMaxCooldown = player.skillCooldown;
      player.charging = false;
      player.chargeSec = 0;
      executeAbility(
        worldCtx,
        player,
        charCfg,
        charCfg.skill,
        'skill',
        player.input.aimX,
        player.input.aimZ,
      );
      return;
    }

    // Primary Attack (Orion hold-to-charge OR standard instant fire)
    if (charCfg.attack.pattern === 'charge') {
      const maxC = charCfg.attack.charge_max_sec ?? 1.1;
      if (player.input.fire && player.fireCooldown <= 0 && player.ammo >= 1) {
        player.charging = true;
        player.chargeSec = Math.min(maxC, player.chargeSec + DT);
      } else if (player.charging && (!player.input.fire || player.ammo < 1)) {
        const ratio = Math.min(1, player.chargeSec / maxC);
        player.charging = false;
        player.chargeSec = 0;
        if (player.ammo >= 1 && player.fireCooldown <= 0) {
          player.ammo--;
          player.fireCooldown = charCfg.fireCooldownSec;
          player.shotsFired++;
          executeAbility(
            worldCtx,
            player,
            charCfg,
            charCfg.attack,
            'attack',
            player.input.aimX,
            player.input.aimZ,
            ratio,
          );
        }
      }
      player.prevFireHeld = player.input.fire;
    } else if (player.input.fire && player.fireCooldown <= 0 && (player.ammo >= 1 || hasBulletStorm)) {
      if (!hasBulletStorm) player.ammo--;
      player.fireCooldown = charCfg.fireCooldownSec / player.fireRateMult;
      player.shotsFired++;
      executeAbility(
        worldCtx,
        player,
        charCfg,
        charCfg.attack,
        'attack',
        player.input.aimX,
        player.input.aimZ,
      );
    }
  }

  private stepPendingCasts(ctx: AbilityWorldContext, cfgs: GameConfigsPayload): void {
    for (let i = this.pendingCasts.length - 1; i >= 0; i--) {
      const pc = this.pendingCasts[i];
      const owner = this.players.get(pc.ownerId);
      if (owner && owner.alive) {
        if (pc.cfg.type === 'dash' || pc.cfg.type === 'melee_arc' || pc.cfg.type === 'beam' || pc.cfg.follow_owner) {
          pc.x = owner.x;
          pc.z = owner.z;
          pc.angle = owner.aimAngle;
        }
      }

      pc.elapsed += DT;
      if (pc.elapsed < pc.castTime) continue;

      this.pendingCasts.splice(i, 1);
      if (!owner || !owner.alive) continue;
      const charCfg = cfgs.characters[owner.character];
      const aimX = pc.x === owner.x && pc.z === owner.z ? owner.x + Math.cos(pc.angle) * 5 : pc.x;
      const aimZ = pc.x === owner.x && pc.z === owner.z ? owner.z + Math.sin(pc.angle) * 5 : pc.z;

      if (pc.cfg.type === 'area' && pc.cfg.duration === 0 && pc.cfg.pattern !== 'carpet') {
        detonateArea(ctx, owner, pc.cfg, pc.slot, pc.x, pc.z, pc.cfg.radius, pc.color);
      } else {
        resolveAbilityImmediate(ctx, owner, charCfg, pc.cfg, pc.slot, aimX, aimZ, pc.angle, 1);
      }
    }
  }

  private stepProjectiles(ctx: AbilityWorldContext, cfgs: GameConfigsPayload, map: MapConfig): void {
    const dmgMult = this.activeModifier === 'double_damage' ? 2 : 1;
    const halfW = map.width * 0.5;
    const halfD = map.depth * 0.5;
    const kept: SimProjectile[] = [];

    for (const proj of this.projectiles) {
      // Sticky bomb attached to player or ground
      if (proj.isSticky && proj.detonateTimer !== undefined && proj.stuckToPlayerId !== undefined) {
        proj.detonateTimer -= DT;
        if (proj.stuckToPlayerId) {
          const stuckTarget = this.players.get(proj.stuckToPlayerId);
          if (stuckTarget && stuckTarget.alive) {
            proj.x = stuckTarget.x + (proj.stuckOffsetX ?? 0);
            proj.z = stuckTarget.z + (proj.stuckOffsetZ ?? 0);
          }
        }
        if (proj.detonateTimer <= 0) {
          const owner = this.players.get(proj.ownerId);
          detonateArea(
            ctx,
            owner,
            {
              ...cfgs.characters.boomer.skill,
              id: proj.abilityId,
              damage: proj.damage,
              heal: 0,
              status: proj.status,
            },
            proj.slot,
            proj.x,
            proj.z,
            proj.aoeRadius || 2.4,
            proj.color,
          );
          continue;
        }
        kept.push(proj);
        continue;
      }

      // Boomerang projectile (Gale)
      if (proj.isBoomerang) {
        const owner = this.players.get(proj.ownerId);
        const speed = Math.hypot(proj.vx, proj.vz) || 14;
        if (!proj.returning) {
          proj.x += proj.vx * DT;
          proj.z += proj.vz * DT;
          proj.traveled += speed * DT;
          if (proj.traveled >= proj.maxRange) {
            proj.returning = true;
            proj.hitPlayerIds.clear(); // Can hit again on return!
          }
        } else {
          const tx = owner ? owner.x : proj.startX;
          const tz = owner ? owner.z : proj.startZ;
          const dx = tx - proj.x;
          const dz = tz - proj.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= 0.8) continue;
          proj.vx = (dx / dist) * speed;
          proj.vz = (dz / dist) * speed;
          proj.x += proj.vx * DT;
          proj.z += proj.vz * DT;
        }

        for (const target of this.players.values()) {
          if (!target.alive || target.isSpectator || target.id === proj.ownerId) continue;
          if (proj.team !== 'FFA' && target.team === proj.team) continue;
          if (proj.hitPlayerIds.has(target.id)) continue;
          const tr = cfgs.characters[target.character].radius;
          if ((target.x - proj.x) ** 2 + (target.z - proj.z) ** 2 <= (tr + proj.radius) ** 2) {
            proj.hitPlayerIds.add(target.id);
            if (owner && proj.slot === 'attack') owner.shotsHit++;
            this.applyDamage(owner, target, proj.damage * dmgMult, cfgs, proj.slot, proj.abilityId, proj.status);
          }
        }
        kept.push(proj);
        continue;
      }

      // Lobbed grenade / poison flask
      if (proj.kind === 'grenade' || proj.kind === 'flask') {
        proj.elapsed += DT;
        if (proj.elapsed < 0) {
          kept.push(proj);
          continue;
        }
        const t = Math.min(1, proj.elapsed / proj.flightTime);
        proj.x = proj.startX + (proj.targetX - proj.startX) * t;
        proj.z = proj.startZ + (proj.targetZ - proj.startZ) * t;
        proj.y = 0.9 + 4 * 3.8 * t * (1 - t);

        if (t >= 1) {
          const owner = this.players.get(proj.ownerId);
          this.transientEvents.push({
            id: `ev_${++this.eventCounter}`,
            kind: 'explosion',
            x: proj.targetX,
            z: proj.targetZ,
            value: proj.aoeRadius,
            color: proj.color,
          });
          for (const wall of this.walls) {
            if (wall.destroyed || !wall.destructible) continue;
            const cx = Math.max(wall.x - wall.w * 0.5, Math.min(proj.targetX, wall.x + wall.w * 0.5));
            const cz = Math.max(wall.z - wall.d * 0.5, Math.min(proj.targetZ, wall.z + wall.d * 0.5));
            if ((proj.targetX - cx) ** 2 + (proj.targetZ - cz) ** 2 <= proj.aoeRadius ** 2) {
              wall.hp -= proj.damage * dmgMult;
              if (wall.hp <= 0) {
                wall.hp = 0;
                wall.destroyed = true;
                this.wallsVersion++;
              }
            }
          }
          let hitAny = false;
          for (const target of this.players.values()) {
            if (!target.alive || target.isSpectator) continue;
            if (proj.team !== 'FFA' && target.team === proj.team) continue;
            if (proj.team === 'FFA' && target.id === proj.ownerId) continue;
            const tr = cfgs.characters[target.character].radius;
            if (Math.hypot(target.x - proj.targetX, target.z - proj.targetZ) <= proj.aoeRadius + tr) {
              hitAny = true;
              this.applyDamage(owner, target, proj.damage * dmgMult, cfgs, proj.slot, proj.abilityId, proj.status);
            }
          }
          if (hitAny && owner && proj.slot === 'attack') owner.shotsHit++;

          if (proj.spawnZoneOnImpact && proj.zoneDuration && proj.zoneDuration > 0) {
            this.zones.push({
              id: `zone_${++this.eventCounter}`,
              ownerId: proj.ownerId,
              team: proj.team,
              slot: proj.slot,
              abilityId: proj.abilityId,
              kind: 'poison',
              x: proj.targetX,
              z: proj.targetZ,
              vx: 0,
              vz: 0,
              radius: proj.aoeRadius,
              color: proj.color,
              timeLeft: proj.zoneDuration,
              tickInterval: 0.5,
              tickAccum: 0,
              damage: 10,
              heal: 0,
              status: proj.status,
              followOwner: false,
            });
          }
          continue;
        }
        kept.push(proj);
        continue;
      }

      // Linear / spread / rail / arrow / orb / sticky in flight
      const speed = Math.hypot(proj.vx, proj.vz);
      const stepDist = speed * DT;
      const substeps = Math.max(1, Math.ceil(stepDist / 0.35));
      const subDt = DT / substeps;
      let removed = false;

      for (let s = 0; s < substeps; s++) {
        proj.x += proj.vx * subDt;
        proj.z += proj.vz * subDt;
        proj.traveled += speed * subDt;

        if (proj.traveled >= proj.maxRange) {
          if (proj.isSticky) {
            proj.stuckToPlayerId = null;
          } else {
            removed = true;
          }
          break;
        }

        if (Math.abs(proj.x) >= halfW - proj.radius || Math.abs(proj.z) >= halfD - proj.radius) {
          if (proj.bouncesLeft > 0) {
            proj.bouncesLeft--;
            if (Math.abs(proj.x) >= halfW - proj.radius) proj.vx *= -1;
            if (Math.abs(proj.z) >= halfD - proj.radius) proj.vz *= -1;
            proj.x = Math.max(-halfW + proj.radius, Math.min(halfW - proj.radius, proj.x));
            proj.z = Math.max(-halfD + proj.radius, Math.min(halfD - proj.radius, proj.z));
          } else if (proj.isSticky) {
            proj.stuckToPlayerId = null;
            break;
          } else {
            removed = true;
            break;
          }
        }

        // Bulwark Dome & Ice Wall projectile blocking
        let blockedBySummon = false;
        for (const sum of this.summons) {
          if (sum.kind === 'dome' && !proj.pierceWalls) {
            const isEnemyProj = sum.team === 'FFA' ? proj.ownerId !== sum.ownerId : proj.team !== sum.team;
            if (isEnemyProj && (proj.x - sum.x) ** 2 + (proj.z - sum.z) ** 2 <= (sum.radius + proj.radius) ** 2) {
              blockedBySummon = true;
              break;
            }
          } else if (sum.kind === 'ice_wall' && !proj.pierceWalls) {
            const hw = (sum.w ?? 2.4) * 0.5;
            const hd = (sum.d ?? 1.2) * 0.5;
            if (Math.abs(proj.x - sum.x) <= hw + proj.radius && Math.abs(proj.z - sum.z) <= hd + proj.radius) {
              sum.hp -= proj.damage * dmgMult;
              blockedBySummon = true;
              break;
            }
          } else if (sum.kind === 'turret') {
            const isEnemyProj = sum.team === 'FFA' ? proj.ownerId !== sum.ownerId : proj.team !== sum.team;
            if (isEnemyProj && (proj.x - sum.x) ** 2 + (proj.z - sum.z) ** 2 <= (sum.radius + proj.radius) ** 2) {
              sum.hp -= proj.damage * dmgMult;
              blockedBySummon = true;
              break;
            }
          }
        }
        if (blockedBySummon) {
          removed = true;
          break;
        }

        // Wall collision
        let hitWall = false;
        for (const wall of this.walls) {
          if (wall.destroyed) continue;
          const minX = wall.x - wall.w * 0.5;
          const maxX = wall.x + wall.w * 0.5;
          const minZ = wall.z - wall.d * 0.5;
          const maxZ = wall.z + wall.d * 0.5;
          const cx = Math.max(minX, Math.min(proj.x, maxX));
          const cz = Math.max(minZ, Math.min(proj.z, maxZ));
          const dx = proj.x - cx;
          const dz = proj.z - cz;
          if (dx * dx + dz * dz <= proj.radius * proj.radius) {
            if (wall.destructible) {
              wall.hp -= proj.damage * dmgMult;
              if (wall.hp <= 0) {
                wall.hp = 0;
                wall.destroyed = true;
                this.wallsVersion++;
              }
            }
            if (proj.pierceWalls) {
              continue;
            }
            if (proj.bouncesLeft > 0) {
              proj.bouncesLeft--;
              const overlapX = Math.min(proj.x - minX, maxX - proj.x);
              const overlapZ = Math.min(proj.z - minZ, maxZ - proj.z);
              if (overlapX < overlapZ) proj.vx *= -1;
              else proj.vz *= -1;
              proj.x += proj.vx * subDt * 1.5;
              proj.z += proj.vz * subDt * 1.5;
            } else if (proj.isSticky) {
              proj.stuckToPlayerId = null;
            } else {
              hitWall = true;
            }
            break;
          }
        }
        if (hitWall || (proj.isSticky && proj.stuckToPlayerId === null)) {
          if (hitWall) removed = true;
          break;
        }

        // Player collision
        const owner = this.players.get(proj.ownerId);
        for (const target of this.players.values()) {
          if (!target.alive || target.isSpectator || target.id === proj.ownerId) continue;
          if (proj.team !== 'FFA' && target.team === proj.team) continue;
          if (proj.hitPlayerIds.has(target.id)) continue;

          const tr = cfgs.characters[target.character].radius;
          const distSq = (target.x - proj.x) ** 2 + (target.z - proj.z) ** 2;
          if (distSq <= (tr + proj.radius) ** 2) {
            // Check Bastion front directional shield
            if (target.shieldTimer > 0) {
              const incomingAngle = Math.atan2(proj.z - target.z, proj.x - target.x);
              const diff = Math.abs(normalizeAngle(incomingAngle - target.aimAngle));
              if (diff <= ((target.shieldConeDeg * Math.PI) / 180) * 0.5) {
                removed = true;
                this.transientEvents.push({
                  id: `ev_${++this.eventCounter}`,
                  kind: 'hit',
                  x: proj.x,
                  z: proj.z,
                  value: 0,
                  color: '#93c5fd',
                });
                break;
              }
            }

            if (proj.isSticky) {
              proj.stuckToPlayerId = target.id;
              proj.stuckOffsetX = proj.x - target.x;
              proj.stuckOffsetZ = proj.z - target.z;
              proj.vx = 0;
              proj.vz = 0;
              break;
            }

            proj.hitPlayerIds.add(target.id);
            if (owner && proj.slot === 'attack') owner.shotsHit++;
            this.applyDamage(
              owner,
              target,
              proj.damage * dmgMult,
              cfgs,
              proj.slot,
              proj.abilityId,
              proj.status,
              proj.executeBonusMax,
            );
            if (!proj.piercePlayers) {
              removed = true;
            }
            break;
          }
        }
        if (removed || (proj.isSticky && proj.stuckToPlayerId !== undefined)) break;
      }

      if (!removed) kept.push(proj);
    }

    this.projectiles = kept;
  }

  private stepZones(ctx: AbilityWorldContext, cfgs: GameConfigsPayload, map: MapConfig): void {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.timeLeft -= DT;
      if (z.timeLeft <= 0) {
        this.zones.splice(i, 1);
        continue;
      }

      const owner = this.players.get(z.ownerId);
      if (z.followOwner && owner && owner.alive) {
        z.x = owner.x;
        z.z = owner.z;
      } else {
        z.x += z.vx * DT;
        z.z += z.vz * DT;
      }

      z.tickAccum += DT;
      if (z.tickAccum >= z.tickInterval) {
        z.tickAccum -= z.tickInterval;
        for (const target of this.players.values()) {
          if (!target.alive || target.isSpectator) continue;
          const tr = cfgs.characters[target.character].radius;
          const dx = z.x - target.x;
          const dz = z.z - target.z;
          const dist = Math.hypot(dx, dz);
          if (dist > z.radius + tr) continue;

          const isAlly =
            owner && (target.id === owner.id || (owner.team !== 'FFA' && target.team === owner.team));

          if (isAlly) {
            if (z.heal > 0) this.applyHeal(owner, target, z.heal * z.tickInterval);
          } else {
            if (z.status?.kind === 'vortex' && !hasStatus(target, 'unstoppable') && !hasStatus(target, 'invuln')) {
              const pullAmt = 1.65 * z.tickInterval;
              const d = Math.max(0.1, dist);
              target.x += (dx / d) * pullAmt;
              target.z += (dz / d) * pullAmt;
              this.resolvePlayerWallsAndBounds(target, tr, map);
            }
            if (z.damage > 0) {
              const dmg =
                z.kind === 'electric'
                  ? z.damage * this.activeModifierScale()
                  : z.damage * z.tickInterval * this.activeModifierScale();
              this.applyDamage(owner, target, dmg, cfgs, z.slot, z.abilityId, z.status);
            } else if (z.status) {
              addOrRefreshStatus(target, z.status, owner?.id ?? 'zone');
            }
          }
        }
      }
    }
  }

  private activeModifierScale(): number {
    return this.activeModifier === 'double_damage' ? 2 : 1;
  }

  private stepSummons(ctx: AbilityWorldContext, cfgs: GameConfigsPayload): void {
    for (let i = this.summons.length - 1; i >= 0; i--) {
      const s = this.summons[i];
      s.timeLeft -= DT;
      if (s.timeLeft <= 0 || s.hp <= 0) {
        this.summons.splice(i, 1);
        continue;
      }

      const owner = this.players.get(s.ownerId);

      if (s.kind === 'mine') {
        if (!s.armed) {
          s.armTimer -= DT;
          if (s.armTimer <= 0) s.armed = true;
          continue;
        }
        let triggered = false;
        for (const target of this.players.values()) {
          if (!target.alive || target.isSpectator || target.id === s.ownerId) continue;
          if (s.team !== 'FFA' && target.team === s.team) continue;
          const tr = cfgs.characters[target.character].radius;
          if ((target.x - s.x) ** 2 + (target.z - s.z) ** 2 <= (1.1 + tr) ** 2) {
            triggered = true;
            break;
          }
        }
        if (triggered) {
          detonateArea(
            ctx,
            owner,
            { ...cfgs.characters.tesla.attack, id: s.abilityId, damage: s.damage, heal: 0, status: null },
            s.slot,
            s.x,
            s.z,
            s.explodeRadius,
            '#0ea5e9',
          );
          this.summons.splice(i, 1);
        }
      } else if (s.kind === 'turret') {
        s.tickAccum += DT;
        if (s.tickAccum >= s.tickInterval) {
          s.tickAccum -= s.tickInterval;
          let nearest: SimPlayer | null = null;
          let bestDist = s.range;
          for (const target of this.players.values()) {
            if (!target.alive || target.isSpectator || target.id === s.ownerId) continue;
            if (s.team !== 'FFA' && target.team === s.team) continue;
            const d = Math.hypot(target.x - s.x, target.z - s.z);
            if (d <= bestDist) {
              bestDist = d;
              nearest = target;
            }
          }
          if (nearest) {
            s.angle = Math.atan2(nearest.z - s.z, nearest.x - s.x);
            this.projectiles.push({
              id: `proj_${++this.projCounter}`,
              ownerId: s.ownerId,
              team: s.team,
              slot: s.slot,
              abilityId: s.abilityId,
              kind: 'bolt',
              color: '#0ea5e9',
              x: s.x + Math.cos(s.angle) * 0.55,
              y: 0.75,
              z: s.z + Math.sin(s.angle) * 0.55,
              startX: s.x,
              startZ: s.z,
              targetX: nearest.x,
              targetZ: nearest.z,
              vx: Math.cos(s.angle) * s.projectileSpeed,
              vz: Math.sin(s.angle) * s.projectileSpeed,
              radius: 0.13,
              damage: s.damage,
              aoeRadius: 0,
              traveled: 0,
              maxRange: s.range,
              elapsed: 0,
              flightTime: 0,
              bouncesLeft: 0,
              pierceWalls: false,
              piercePlayers: false,
              hitPlayerIds: new Set(),
              status: null,
              executeBonusMax: 0,
            });
          }
        }
      }
    }
  }

  private stepBeams(_ctx: AbilityWorldContext, cfgs: GameConfigsPayload): void {
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.timeLeft -= DT;
      const owner = this.players.get(b.ownerId);
      if (b.timeLeft <= 0 || !owner || !owner.alive) {
        this.beams.splice(i, 1);
        continue;
      }
      b.x = owner.x;
      b.z = owner.z;
      b.angle = owner.aimAngle;

      b.tickAccum += DT;
      if (b.tickAccum >= b.tickInterval) {
        b.tickAccum -= b.tickInterval;
        const dirX = Math.cos(b.angle);
        const dirZ = Math.sin(b.angle);
        const dmg = b.dps * b.tickInterval * this.activeModifierScale();

        for (const target of this.players.values()) {
          if (!target.alive || target.isSpectator || target.id === owner.id) continue;
          if (b.team !== 'FFA' && target.team === b.team) continue;
          const dx = target.x - b.x;
          const dz = target.z - b.z;
          const along = dx * dirX + dz * dirZ;
          if (along < 0 || along > b.range) continue;
          const perp = Math.abs(-dirZ * dx + dirX * dz);
          const tr = cfgs.characters[target.character].radius;
          if (perp <= b.width * 0.5 + tr) {
            this.applyDamage(owner, target, dmg, cfgs, b.slot, b.abilityId, null);
          }
        }
      }
    }
  }

  private applyHeal(healer: SimPlayer | undefined, target: SimPlayer, amount: number): void {
    const healed = Math.min(target.maxHp - target.hp, Math.round(amount));
    if (healed <= 0) return;
    target.hp += healed;
    if (healer) healer.healingDone += healed;
    this.transientEvents.push({
      id: `ev_${++this.eventCounter}`,
      kind: 'heal',
      x: target.x,
      z: target.z,
      value: healed,
      color: '#22c55e',
    });
  }

  private applyDamage(
    attacker: SimPlayer | undefined,
    target: SimPlayer,
    rawDmg: number,
    cfgs: GameConfigsPayload,
    slot: AbilitySlot,
    abilityId: string,
    status: AbilityStatusConfig | null,
    executeBonusMax = 0,
  ): void {
    if (hasStatus(target, 'invuln')) return;

    // Consume Execute Mark if present
    let finalDmg = rawDmg;
    const markIdx = target.statuses.findIndex((s) => s.kind === 'marked' && s.timeLeft > 0);
    if (markIdx >= 0 && rawDmg > 0) {
      const missingRatio = 1 - target.hp / Math.max(1, target.maxHp);
      const bonusMult = 1 + (target.statuses[markIdx].value || 0.6) * missingRatio;
      finalDmg *= bonusMult;
      target.statuses.splice(markIdx, 1);
    } else if (executeBonusMax > 0) {
      const missingRatio = 1 - target.hp / Math.max(1, target.maxHp);
      finalDmg *= 1 + executeBonusMax * missingRatio;
    }

    const dmg = Math.min(target.hp, Math.round(finalDmg));
    if (dmg <= 0) return;

    target.hp -= dmg;
    target.damageTaken += dmg;
    if (target.isDummy) {
      this.dummyLastHitAt.set(target.id, this.roundElapsedSec);
    }
    if (this.mode === 'practice' && attacker && !attacker.isDummy) {
      this.practiceHits.push({ t: this.roundElapsedSec, dmg });
      this.practiceSettings.totalDamage += dmg;
    }
    if (attacker && attacker.id !== target.id) {
      target.recentDamagers.set(attacker.id, this.roundElapsedSec);
    }

    if (status) {
      addOrRefreshStatus(target, status, attacker?.id ?? 'arena');
    }

    if (attacker) {
      attacker.damageDealt += dmg;
      if (slot === 'skill') attacker.skillHits++;
      if (slot === 'ultimate') {
        attacker.ultHits++;
        attacker.ultDamage += dmg;
      }

      // Ultimate charges ONLY from damage dealt (and non-ult damage so ults don't self-feed)
      if (slot !== 'ultimate') {
        const prevCharge = attacker.ultCharge;
        attacker.ultCharge = Math.min(attacker.ultCost, attacker.ultCharge + dmg);
        if (
          prevCharge < attacker.ultCost &&
          attacker.ultCharge >= attacker.ultCost &&
          attacker.timeToFirstUltSec === null
        ) {
          attacker.timeToFirstUltSec = this.roundElapsedSec;
        }
      }

      // Rex Unstoppable lifesteal
      if (attacker.lifestealRatio > 0 && attacker.alive) {
        this.applyHeal(attacker, attacker, dmg * attacker.lifestealRatio);
      }

      // Ember Thorn Aura damage reflection
      if (target.reflectRatio > 0 && attacker.alive && attacker.id !== target.id && abilityId !== 'thorn_reflect') {
        const refDmg = Math.max(1, Math.round(dmg * target.reflectRatio));
        this.applyDamage(target, attacker, refDmg, cfgs, 'skill', 'thorn_reflect', null);
      }
    }

    this.transientEvents.push({
      id: `ev_${++this.eventCounter}`,
      kind: 'hit',
      x: target.x,
      z: target.z,
      value: dmg,
      color: attacker ? cfgs.characters[attacker.character].color : '#f59e0b',
    });

    this.pendingLogEvents.push({
      configVersion: cfgs.configVersion,
      matchId: this.currentMatchId,
      tSec: this.roundElapsedSec,
      eventType: 'hit',
      abilityId,
      actorId: attacker?.id ?? 'arena',
      targetId: target.id,
      value: dmg,
      posX: target.x,
      posZ: target.z,
    });

    if (target.hp <= 0) {
      target.hp = 0;
      target.alive = false;
      target.deaths++;
      const victimStreak = target.killStreak;
      target.killStreak = 0;
      target.multiKillCount = 0;
      target.multiKillTimer = 0;
      target.statuses = [];
      const modeCfg = cfgs.modes[this.mode];
      if (this.mode === 'attack_defend') {
        target.respawnTimer =
          target.team === this.attackingTeam
            ? this.attackerWaveTimer
            : modeCfg.defenderRespawnSec || 12;
      } else {
        target.respawnTimer = modeCfg.respawnSec;
      }

      // Credit assists to teammates who damaged victim in last 5.5s
      const assistNames: string[] = [];
      for (const [assisterId, hitT] of target.recentDamagers.entries()) {
        if (assisterId === attacker?.id) continue;
        if (this.roundElapsedSec - hitT <= 5.5) {
          const assister = this.players.get(assisterId);
          if (assister && (assister.team === 'FFA' ? false : assister.team !== target.team)) {
            assister.assists++;
            assistNames.push(assister.name);
          }
        }
      }
      target.recentDamagers.clear();

      if (attacker && attacker.id !== target.id) {
        attacker.kills++;
        attacker.killStreak++;
        attacker.multiKillCount = attacker.multiKillTimer > 0 ? attacker.multiKillCount + 1 : 1;
        attacker.multiKillTimer = 6.5;
        if (attacker.team === 'A') this.kills.A++;
        if (attacker.team === 'B') this.kills.B++;

        // ML-style announcements
        const heroName = cfgs.characters[attacker.character]?.name ?? attacker.character;
        let annTitle = '';
        let annSub = `${attacker.name} (${heroName}) eliminated ${target.name}`;
        let tier: CombatEventNotice['tier'] = 'spree';

        if (!this.firstBloodAwarded) {
          this.firstBloodAwarded = true;
          annTitle = 'FIRST BLOOD!';
          tier = 'first_blood';
        }
        if (attacker.multiKillCount === 2) {
          annTitle = 'DOUBLE KILL!';
          tier = 'double';
        } else if (attacker.multiKillCount === 3) {
          annTitle = 'TRIPLE KILL!';
          tier = 'triple';
        } else if (attacker.multiKillCount === 4) {
          annTitle = 'MANIAC!';
          tier = 'maniac';
        } else if (attacker.multiKillCount >= 5) {
          annTitle = 'SAVAGE!';
          tier = 'savage';
        } else if (victimStreak >= 3) {
          annTitle = 'SHUT DOWN!';
          annSub = `${attacker.name} ended ${target.name}'s ${victimStreak}-kill streak!`;
          tier = 'shutdown';
        } else if (!annTitle) {
          if (attacker.killStreak === 3) annTitle = 'KILLING SPREE!';
          else if (attacker.killStreak === 4) annTitle = 'MEGA KILL!';
          else if (attacker.killStreak === 5) annTitle = 'UNSTOPPABLE!';
          else if (attacker.killStreak === 6) annTitle = 'MONSTER KILL!';
          else if (attacker.killStreak >= 7) annTitle = 'GODLIKE!';
        }

        if (annTitle) {
          this.transientEvents.push({
            id: `ev_${++this.eventCounter}`,
            kind: 'announcement',
            x: target.x,
            z: target.z,
            title: annTitle,
            subtext: annSub,
            color: cfgs.characters[attacker.character].color,
            tier,
          });
        }

        if (attacker.isBot && Math.random() < 0.35) {
          this.triggerEmote(attacker.id, attacker.multiKillCount >= 2 ? 'fire' : 'laugh');
        }
      }

      this.transientEvents.push({
        id: `ev_${++this.eventCounter}`,
        kind: 'kill',
        x: target.x,
        z: target.z,
        killerName: attacker?.name ?? 'Arena',
        victimName: target.name,
        killerHero: attacker?.character,
        victimHero: target.character,
        assistNames,
        text: `${attacker?.name ?? 'Arena'} eliminated ${target.name}`,
        color: '#ef4444',
      });

      this.pendingLogEvents.push({
        configVersion: cfgs.configVersion,
        matchId: this.currentMatchId,
        tSec: this.roundElapsedSec,
        eventType: 'kill',
        abilityId,
        actorId: attacker?.id ?? 'arena',
        targetId: target.id,
        value: 1,
        posX: target.x,
        posZ: target.z,
      });
    }
  }

  private resolvePlayerWallsAndBounds(player: SimPlayer, radius: number, map: MapConfig): void {
    const halfW = map.width * 0.5 - radius;
    const halfD = map.depth * 0.5 - radius;
    player.x = Math.max(-halfW, Math.min(halfW, player.x));
    player.z = Math.max(-halfD, Math.min(halfD, player.z));

    const blockers: Array<{ x: number; z: number; w: number; d: number }> = [];
    for (const w of this.walls) {
      if (!w.destroyed) blockers.push(w);
    }
    for (const s of this.summons) {
      if (s.kind === 'ice_wall') {
        blockers.push({ x: s.x, z: s.z, w: s.w ?? 2.6, d: s.d ?? 1.2 });
      }
    }

    for (const wall of blockers) {
      const minX = wall.x - wall.w * 0.5;
      const maxX = wall.x + wall.w * 0.5;
      const minZ = wall.z - wall.d * 0.5;
      const maxZ = wall.z + wall.d * 0.5;

      const cx = Math.max(minX, Math.min(player.x, maxX));
      const cz = Math.max(minZ, Math.min(player.z, maxZ));
      const dx = player.x - cx;
      const dz = player.z - cz;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        if (distSq > 0.00001) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          player.x += (dx / dist) * push;
          player.z += (dz / dist) * push;
        } else {
          const left = player.x - minX;
          const right = maxX - player.x;
          const top = player.z - minZ;
          const bottom = maxZ - player.z;
          const m = Math.min(left, right, top, bottom);
          if (m === left) player.x = minX - radius;
          else if (m === right) player.x = maxX + radius;
          else if (m === top) player.z = minZ - radius;
          else player.z = maxZ + radius;
        }
      }
    }
  }

  private runBotAI(bot: SimPlayer, cfgs: GameConfigsPayload, map: MapConfig): void {
    const charCfg = cfgs.characters[bot.character];
    const diff = this.mode === 'custom' ? this.customSettings.botDifficulty : 'normal';
    const aimLead = diff === 'hard' ? 0.22 : diff === 'easy' ? 0.0 : 0.1;
    const jitter = diff === 'easy' ? 1.15 : diff === 'hard' ? 0.12 : 0.35;
    const strafeScale = diff === 'hard' ? 0.85 : diff === 'easy' ? 0.35 : 0.65;
    const fireProb = diff === 'easy' ? 0.55 : diff === 'hard' ? 1.0 : 0.88;
    const skillProb = diff === 'easy' ? 0.25 : diff === 'hard' ? 1.0 : 0.75;

    bot.botStrafeTimer -= DT;
    if (bot.botStrafeTimer <= 0) {
      bot.botStrafeTimer = diff === 'hard' ? 0.5 + Math.random() * 0.7 : 0.8 + Math.random() * 1.2;
      bot.botStrafeDir *= -1;
    }

    let nearest: SimPlayer | null = null;
    let nearestDist = Infinity;
    for (const other of this.players.values()) {
      if (!other.alive || other.isSpectator || other.id === bot.id) continue;
      if (bot.team !== 'FFA' && other.team === bot.team) continue;
      const d = Math.hypot(other.x - bot.x, other.z - bot.z);
      if (d < nearestDist) {
        nearestDist = d;
        nearest = other;
      }
    }

    const obj = map.objective;
    let moveX = 0;
    let moveZ = 0;

    if (nearest) {
      const targetX = nearest.x + nearest.vx * aimLead + (Math.random() - 0.5) * jitter;
      const targetZ = nearest.z + nearest.vz * aimLead + (Math.random() - 0.5) * jitter;
      const dx = nearest.x - bot.x;
      const dz = nearest.z - bot.z;
      const dist = Math.max(0.01, Math.hypot(dx, dz));
      const nx = dx / dist;
      const nz = dz / dist;

      const preferredDist =
        charCfg.role === 'tank' || charCfg.role === 'assassin'
          ? Math.max(1.8, charCfg.attack.range * 0.72)
          : charCfg.role === 'damage_dealer'
            ? Math.max(2.6, Math.min(6.2, charCfg.attack.range * 0.78))
            : charCfg.role === 'artillery'
              ? 6.8
              : charCfg.role === 'controller' || charCfg.role === 'support'
                ? 6.2
                : 8.8;

      if (dist > preferredDist + 1.0) {
        moveX = nx;
        moveZ = nz;
      } else if (dist < preferredDist - 1.2) {
        moveX = -nx;
        moveZ = -nz;
      }
      moveX += -nz * bot.botStrafeDir * strafeScale;
      moveZ += nx * bot.botStrafeDir * strafeScale;

      if (this.mode === 'attack_defend' && Math.hypot(bot.x - obj.x, bot.z - obj.z) > 6) {
        const ox = obj.x - bot.x;
        const oz = obj.z - bot.z;
        const od = Math.max(0.01, Math.hypot(ox, oz));
        moveX = moveX * 0.4 + (ox / od) * 0.6;
        moveZ = moveZ * 0.4 + (oz / od) * 0.6;
      }

      const probeX = bot.x + moveX * 1.4;
      const probeZ = bot.z + moveZ * 1.4;
      const blocked = this.walls.some(
        (w) =>
          !w.destroyed &&
          Math.abs(probeX - w.x) < w.w * 0.5 + 0.8 &&
          Math.abs(probeZ - w.z) < w.d * 0.5 + 0.8,
      );
      if (blocked) {
        moveX = -nz * bot.botStrafeDir;
        moveZ = nx * bot.botStrafeDir;
      }

      const attackMax = charCfg.attack.pattern === 'charge' ? charCfg.attack.range * 1.6 : charCfg.attack.range * 1.05;
      let shouldFire = dist <= attackMax && bot.ammo >= 1 && Math.random() <= fireProb;
      if (charCfg.attack.pattern === 'charge' && bot.charging && bot.chargeSec >= 0.75) {
        shouldFire = false; // Release charge!
      }

      const skillRange = charCfg.skill.range > 0 ? charCfg.skill.range : (charCfg.skill.radius || 5);
      const shouldSkill =
        bot.skillCooldown <= 0 &&
        Math.random() <= skillProb &&
        (charCfg.skill.heal > 0 ? bot.hp < bot.maxHp * 0.85 : dist <= Math.max(4, skillRange));
      const ultRange = charCfg.ultimate.range > 0 ? charCfg.ultimate.range : (charCfg.ultimate.radius || 6);
      const shouldUlt = bot.ultCharge >= charCfg.ultCost && dist <= Math.max(4.5, ultRange);

      bot.input = {
        seq: bot.input.seq + 1,
        moveX,
        moveZ,
        aimX: charCfg.skill.heal > 0 && shouldSkill ? bot.x : targetX,
        aimZ: charCfg.skill.heal > 0 && shouldSkill ? bot.z : targetZ,
        fire: shouldFire,
        skill: shouldSkill,
        ult: shouldUlt,
      };
    } else {
      const dx = obj.x - bot.x;
      const dz = obj.z - bot.z;
      const d = Math.hypot(dx, dz);
      bot.input = {
        seq: bot.input.seq + 1,
        moveX: d > 1 ? dx / d : 0,
        moveZ: d > 1 ? dz / d : 0,
        aimX: obj.x,
        aimZ: obj.z,
        fire: false,
        skill: false,
        ult: false,
      };
    }
  }

  private evaluateEndConditions(cfgs: GameConfigsPayload): void {
    const modeCfg = cfgs.modes[this.mode];

    if (this.mode === 'practice') {
      return;
    }

    if (this.mode === 'duel') {
      const aliveA = [...this.players.values()].filter((p) => !p.isSpectator && p.team === 'A' && p.alive);
      const aliveB = [...this.players.values()].filter((p) => !p.isSpectator && p.team === 'B' && p.alive);
      if (aliveA.length === 0 || aliveB.length === 0) {
        const winner = aliveA.length > 0 ? 'A' : aliveB.length > 0 ? 'B' : 'DRAW';
        this.finishRound(winner, 'elimination', cfgs);
        return;
      }
      if (this.timeLeftSec <= 0) {
        const hpA = aliveA.reduce((s, p) => s + p.hp, 0);
        const hpB = aliveB.reduce((s, p) => s + p.hp, 0);
        const winner = hpA > hpB ? 'A' : hpB > hpA ? 'B' : 'DRAW';
        this.finishRound(winner, 'time_limit_hp', cfgs);
      }
      return;
    }

    if (this.mode === 'team_match' || this.mode === 'custom') {
      const targetKills = this.mode === 'custom' ? this.customSettings.targetKills : modeCfg.targetKills;
      if (this.kills.A >= targetKills || this.kills.B >= targetKills) {
        const winner = this.kills.A >= targetKills ? 'A' : 'B';
        this.finishRound(winner, 'target_kills', cfgs);
        return;
      }
      if (this.timeLeftSec <= 0) {
        const winner = this.kills.A > this.kills.B ? 'A' : this.kills.B > this.kills.A ? 'B' : 'DRAW';
        this.finishRound(winner, 'time_limit', cfgs);
      }
      return;
    }

    if (this.mode === 'attack_defend') {
      const atk = this.attackingTeam;
      const def = atk === 'A' ? 'B' : 'A';
      if (this.captureProgress[atk] >= modeCfg.targetCaptureSec) {
        this.halfTimes[atk] = this.roundElapsedSec;
        this.finishRound(atk, 'objective_captured', cfgs);
        return;
      }
      if (this.timeLeftSec <= 0) {
        this.halfTimes[atk] = modeCfg.roundDurationSec;
        this.finishRound(def, 'defense_held', cfgs);
      }
      return;
    }

    if (this.mode === 'chaos') {
      if (this.timeLeftSec <= 0) {
        const sorted = [...this.players.values()]
          .filter((p) => !p.isSpectator)
          .sort((a, b) => b.kills - a.kills || b.damageDealt - a.damageDealt);
        const winner = sorted[0]?.id ?? 'DRAW';
        this.finishRound(winner, 'time_limit', cfgs);
      }
    }
  }

  private finishRound(winner: string, reason: string, cfgs: GameConfigsPayload): void {
    const modeCfg = cfgs.modes[this.mode];
    this.roundWinner = winner;
    this.roundEndReason = reason;

    const teamAComp = [...this.players.values()]
      .filter((p) => p.team === 'A')
      .map((p) => p.character)
      .sort()
      .join('+') || 'FFA';
    const teamBComp = [...this.players.values()]
      .filter((p) => p.team === 'B')
      .map((p) => p.character)
      .sort()
      .join('+') || 'FFA';

    if (this.mode !== 'practice') {
      logMatch({
        configVersion: cfgs.configVersion,
        matchId: this.currentMatchId,
        mode: this.mode,
        mapId: this.mapId,
        durationSec: this.roundElapsedSec,
        winnerTeam: winner,
        endReason: reason,
        teamAComp,
        teamBComp,
      });

      for (const p of this.players.values()) {
        if (p.isSpectator) continue;
        const won = this.mode === 'chaos' ? p.id === winner : p.team === winner;
        logPlayerRound({
          configVersion: cfgs.configVersion,
          matchId: this.currentMatchId,
          playerId: p.id,
          playerName: p.name,
          isBot: p.isBot,
          team: p.team,
          character: p.character,
          kills: p.kills,
          deaths: p.deaths,
          damageDealt: p.damageDealt,
          damageTaken: p.damageTaken,
          shotsFired: p.shotsFired,
          shotsHit: p.shotsHit,
          skillUses: p.skillUses,
          skillHits: p.skillHits,
          ultUses: p.ultUses,
          ultHits: p.ultHits,
          ultDamage: p.ultDamage,
          timeToFirstUltSec: p.timeToFirstUltSec,
          timeAliveSec: p.timeAliveSec,
          won,
        });
      }
    }

    const combatants = [...this.players.values()].filter((p) => !p.isSpectator);
    const totalDmgAll = Math.max(
      1,
      combatants.reduce((s, p) => s + p.damageDealt, 0),
    );
    const totalHealAll = Math.max(
      1,
      combatants.reduce((s, p) => s + p.healingDone, 0),
    );

    const computeScore = (p: SimPlayer): number => {
      const kdaTerm = p.kills * 1.45 + p.assists * 0.85 - p.deaths * 0.7;
      const dmgShare = (p.damageDealt / totalDmgAll) * 4.5;
      const healShare = (p.healingDone / totalHealAll) * 1.6;
      const raw = 5.0 + kdaTerm + dmgShare + healShare;
      return Math.round(Math.max(3.0, Math.min(12.5, raw)) * 10) / 10;
    };

    const allP = combatants;
    const scored = allP.map((p) => ({
      player: p,
      score: computeScore(p),
      won: this.mode === 'chaos' ? p.id === winner : p.team === winner,
    }));

    const winners = scored.filter((s) => s.won).sort((a, b) => b.score - a.score);
    const losers = scored.filter((s) => !s.won).sort((a, b) => b.score - a.score);
    const topDmgPlayer = [...allP].sort((a, b) => b.damageDealt - a.damageDealt)[0];
    const topHealPlayer = [...allP].sort((a, b) => b.healingDone - a.healingDone)[0];

    for (const item of scored) {
      const p = item.player;
      let medal: MedalTier = 'BRONZE';
      if (winners[0]?.player.id === p.id) {
        medal = 'MVP';
      } else if (losers[0]?.player.id === p.id && losers.length > 0 && item.score >= 5.5) {
        medal = 'MVP_LOSS';
      } else if (item.score >= 8.2) {
        medal = 'GOLD';
      } else if (item.score >= 5.8) {
        medal = 'SILVER';
      } else {
        medal = 'BRONZE';
      }
      p.medal = medal;

      if (p.id === topDmgPlayer?.id && p.damageDealt > 0) {
        p.mvpBadge = 'Damage King';
      } else if (p.id === topHealPlayer?.id && p.healingDone >= 40) {
        p.mvpBadge = 'Lifesaver';
      } else if (p.deaths === 0 && p.kills >= 2) {
        p.mvpBadge = 'Unbreakable';
      } else if (p.assists >= 3) {
        p.mvpBadge = 'Playmaker';
      }
    }

    if (this.mode === 'duel') {
      if (winner === 'A') this.roundScores.A++;
      if (winner === 'B') this.roundScores.B++;
      const needed = Math.ceil((modeCfg.bestOf || 3) / 2);
      if (this.roundScores.A >= needed || this.roundScores.B >= needed || this.roundNumber >= modeCfg.bestOf) {
        this.matchWinner =
          this.roundScores.A > this.roundScores.B
            ? 'Team A'
            : this.roundScores.B > this.roundScores.A
              ? 'Team B'
              : 'Draw';
        this.phase = 'match_over';
      } else {
        this.phase = 'round_over';
        this.roundOverTimer = ROUND_OVER_AUTO_SEC;
      }
    } else if (this.mode === 'attack_defend') {
      if (this.halfNumber === 1) {
        this.phase = 'round_over';
        this.roundOverTimer = ROUND_OVER_AUTO_SEC;
      } else {
        const progA = this.captureProgress.A;
        const progB = this.captureProgress.B;
        if (Math.abs(progA - progB) > 0.05) {
          this.matchWinner = progA > progB ? 'Team A' : 'Team B';
        } else {
          this.matchWinner =
            this.halfTimes.A < this.halfTimes.B
              ? 'Team A'
              : this.halfTimes.B < this.halfTimes.A
                ? 'Team B'
                : 'Draw';
        }
        this.phase = 'match_over';
      }
    } else if (this.mode === 'chaos') {
      const winnerPlayer = this.players.get(winner);
      this.matchWinner = winnerPlayer ? winnerPlayer.name : 'Draw';
      this.phase = 'match_over';
    } else {
      this.matchWinner = winner === 'A' ? 'Team A' : winner === 'B' ? 'Team B' : 'Draw';
      this.phase = 'match_over';
    }

    this.broadcastState();
  }

  public getSummary(): RoomSummary {
    const modeCfg = this.getConfigs().modes[this.mode];
    const all = [...this.players.values()];
    return {
      roomCode: this.code,
      mode: this.mode,
      mapId: this.mapId,
      phase: this.phase,
      playerCount: all.filter((p) => !p.isSpectator).length,
      maxPlayers: this.mode === 'custom' ? this.customSettings.maxPerTeam * 2 : modeCfg.maxPlayers,
      spectatorCount: all.filter((p) => p.isSpectator).length,
    };
  }

  public toSnapshot(forceFull = false): RoomStateSnapshot {
    const cfgs = this.getConfigs();
    const modeCfg = cfgs.modes[this.mode];
    const includeWalls =
      forceFull ||
      this.phase !== 'playing' ||
      this.wallsVersion !== this.lastBroadcastWallsVersion ||
      this.phase !== this.lastBroadcastPhase;
    const includeLobbyPlayers =
      forceFull ||
      this.phase !== 'playing' ||
      this.playersVersion !== this.lastBroadcastPlayersVersion ||
      this.phase !== this.lastBroadcastPhase;

    const lobbyPlayers: RoomPlayerLobby[] = [...this.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      isSpectator: p.isSpectator,
      team: p.team,
      character: p.character,
      battleSpell: p.battleSpell,
      ready: p.ready,
      connected: p.connected,
    }));

    const combatants = [...this.players.values()].filter((p) => !p.isSpectator);
    const totalDmgAll = Math.max(
      1,
      combatants.reduce((s, p) => s + p.damageDealt, 0),
    );
    const totalHealAll = Math.max(
      1,
      combatants.reduce((s, p) => s + p.healingDone, 0),
    );

    const lastInputSeq: Record<string, number> = {};
    const actorSnapshots: PlayerSnapshot[] = combatants.map((p) => {
      if (!p.isBot && p.input.seq > 0) lastInputSeq[p.id] = p.input.seq;
      const charCfg = cfgs.characters[p.character];
      const maxC = charCfg.attack.charge_max_sec ?? 1.1;
      const pending = this.pendingCasts.find((pc) => pc.ownerId === p.id && pc.elapsed >= 0);
      const liveScore =
        5.0 +
        p.kills * 1.45 +
        p.assists * 0.85 -
        p.deaths * 0.7 +
        (p.damageDealt / totalDmgAll) * 4.5 +
        (p.healingDone / totalHealAll) * 1.6;
      return {
        id: p.id,
        name: p.name,
        isBot: p.isBot,
        isSpectator: p.isSpectator,
        isDummy: p.isDummy,
        team: p.team,
        character: p.character,
        x: r2(p.x),
        z: r2(p.z),
        vx: r2(p.vx),
        vz: r2(p.vz),
        aimAngle: r2(p.aimAngle),
        hp: Math.round(p.hp),
        maxHp: p.maxHp,
        ammo: p.ammo,
        maxAmmo: p.maxAmmo,
        reloadProgress: p.ammo < p.maxAmmo ? r2(Math.min(1, p.reloadTimer / charCfg.reloadSec)) : 1,
        skillCooldown: r2(p.skillCooldown),
        skillMaxCooldown: p.skillMaxCooldown,
        battleSpell: p.battleSpell,
        spellCooldown: r2(p.spellCooldown),
        spellMaxCooldown: p.spellMaxCooldown,
        ultCharge: Math.round(p.ultCharge),
        ultCost: p.ultCost,
        alive: p.alive,
        respawnTimer: r2(Math.max(0, p.respawnTimer)),
        inBush: p.inBush,
        dashing: p.dashTimer > 0,
        shieldActive: p.shieldTimer > 0,
        shieldConeDeg: p.shieldConeDeg,
        chargeRatio: p.charging ? r2(Math.min(1, p.chargeSec / maxC)) : 0,
        castingSlot: pending ? pending.slot : null,
        castingProgress: pending ? r2(Math.min(1, pending.elapsed / Math.max(0.05, pending.castTime))) : 0,
        statuses: p.statuses.map((s) => s.kind),
        activeEmote: p.activeEmote ? { ...p.activeEmote, timeLeft: r2(p.activeEmote.timeLeft) } : null,
        kills: p.kills,
        deaths: p.deaths,
        assists: p.assists,
        damageDealt: Math.round(p.damageDealt),
        healingDone: Math.round(p.healingDone),
        killStreak: p.killStreak,
        rating: Math.round(Math.max(3.0, Math.min(12.5, liveScore)) * 10) / 10,
        medal: p.medal,
        mvpBadge: p.mvpBadge,
      };
    });

    const projSnapshots: ProjectileSnapshot[] = this.projectiles
      .filter((p) => p.elapsed >= 0)
      .map((p) => ({
        id: p.id,
        ownerId: p.ownerId,
        team: p.team,
        kind: p.kind,
        color: p.color,
        x: r2(p.x),
        y: r2(p.y),
        z: r2(p.z),
        vx: r2(p.vx),
        vz: r2(p.vz),
        radius: r2(p.radius),
        targetX: p.kind === 'grenade' || p.kind === 'flask' ? r2(p.targetX) : undefined,
        targetZ: p.kind === 'grenade' || p.kind === 'flask' ? r2(p.targetZ) : undefined,
        aoeRadius: p.aoeRadius > 0 ? r2(p.aoeRadius) : undefined,
        progress:
          p.kind === 'grenade' || p.kind === 'flask'
            ? r2(Math.min(1, p.elapsed / p.flightTime))
            : undefined,
      }));

    const telegraphs = [
      ...this.pendingCasts
        .filter((pc) => pc.elapsed >= 0)
        .map((pc) => ({
          id: pc.id,
          shape: pc.shape,
          x: r2(pc.x),
          z: r2(pc.z),
          radius: r2(pc.cfg.radius),
          angle: r2(pc.angle),
          coneDeg: pc.cfg.cone_deg,
          range: pc.cfg.range,
          progress: r2(Math.min(1, pc.elapsed / Math.max(0.05, pc.castTime))),
          color: pc.color,
        })),
      ...this.projectiles
        .filter((p) => p.isSticky && p.detonateTimer !== undefined && p.stuckToPlayerId !== undefined)
        .map((p) => ({
          id: `tele_${p.id}`,
          shape: 'circle' as const,
          x: r2(p.x),
          z: r2(p.z),
          radius: r2(p.aoeRadius || 2.4),
          angle: 0,
          progress: r2(Math.min(1, 1 - (p.detonateTimer ?? 0) / 1.5)),
          color: p.color,
        })),
    ];

    return {
      roomCode: this.code,
      phase: this.phase,
      mode: this.mode,
      mapId: this.mapId,
      configVersion: cfgs.configVersion,
      hostId: this.hostId,
      players: includeLobbyPlayers ? lobbyPlayers : [],
      playersVersion: this.playersVersion,
      roundNumber: this.roundNumber,
      totalRounds: modeCfg.bestOf,
      roundScores: this.roundScores,
      halfNumber: this.halfNumber,
      attackingTeam: this.attackingTeam,
      captureProgress: { A: r2(this.captureProgress.A), B: r2(this.captureProgress.B) },
      halfTimes: { A: r2(this.halfTimes.A), B: r2(this.halfTimes.B) },
      kills: this.kills,
      timeLeftSec: r2(this.timeLeftSec),
      activeModifier: this.activeModifier,
      nextModifierInSec: r2(Math.max(0, this.modifierTimer)),
      roundWinner: this.roundWinner,
      roundEndReason: this.roundEndReason,
      matchWinner: this.matchWinner,
      actorSnapshots,
      projectiles: projSnapshots,
      zones: this.zones.map((z) => ({
        id: z.id,
        ownerId: z.ownerId,
        team: z.team,
        kind: z.kind,
        x: r2(z.x),
        z: r2(z.z),
        radius: r2(z.radius),
        color: z.color,
        timeLeft: r2(z.timeLeft),
      })),
      summons: this.summons.map((s) => ({
        id: s.id,
        ownerId: s.ownerId,
        team: s.team,
        kind: s.kind,
        x: r2(s.x),
        z: r2(s.z),
        angle: r2(s.angle),
        radius: r2(s.radius),
        w: s.w,
        d: s.d,
        hp: Math.round(s.hp),
        maxHp: s.maxHp,
        armed: s.armed,
        timeLeft: r2(s.timeLeft),
      })),
      beams: this.beams.map((b) => ({
        id: b.id,
        ownerId: b.ownerId,
        team: b.team,
        x: r2(b.x),
        z: r2(b.z),
        angle: r2(b.angle),
        range: r2(b.range),
        width: r2(b.width),
        color: b.color,
      })),
      telegraphs,
      wallsVersion: this.wallsVersion,
      walls: includeWalls ? this.walls : undefined,
      customSettings: this.mode === 'custom' ? { ...this.customSettings } : undefined,
      practiceSettings: this.mode === 'practice' ? { ...this.practiceSettings } : undefined,
      chatMessages: this.phase === 'lobby' || forceFull ? this.chatMessages.slice(-25) : undefined,
      lastInputSeq,
      serverTime: Date.now(),
      events: this.transientEvents,
    };
  }

  public broadcastState(forceFull = false): void {
    const snap = this.toSnapshot(forceFull);
    const payload = JSON.stringify({
      type: 'room_state',
      state: snap,
    });
    if (snap.walls) this.lastBroadcastWallsVersion = this.wallsVersion;
    if (snap.players.length > 0 || this.players.size === 0) this.lastBroadcastPlayersVersion = this.playersVersion;
    this.lastBroadcastPhase = this.phase;

    for (const p of this.players.values()) {
      if (p.ws && p.ws.readyState === 1) {
        p.ws.send(payload);
      }
    }
  }
}
