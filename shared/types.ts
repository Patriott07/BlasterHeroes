export type HeroRole =
  | 'damage_dealer'
  | 'tank'
  | 'assassin'
  | 'marksman'
  | 'artillery'
  | 'controller'
  | 'support';

export type CharacterId =
  | 'garo'
  | 'bastion'
  | 'rex'
  | 'magna'
  | 'ember'
  | 'kestrel'
  | 'vex'
  | 'tala'
  | 'nyx'
  | 'orion'
  | 'boomer'
  | 'mira'
  | 'tesla'
  | 'fuse'
  | 'gale'
  | 'titan'
  | 'blaze'
  | 'kronos'
  | 'viper'
  | 'ghost'
  | 'solaris'
  | 'quake'
  | 'frost'
  | 'lumen'
  | 'bard';

export type BattleSpellId =
  | 'flicker'
  | 'sprint'
  | 'execute'
  | 'revitalize'
  | 'aegis'
  | 'vengeance';

export type ModeId = 'duel' | 'team_match' | 'attack_defend' | 'chaos' | 'custom' | 'practice';

export type TeamId = 'A' | 'B' | 'FFA' | 'SPEC';

export type BotDifficulty = 'easy' | 'normal' | 'hard';

export interface LobbyChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  team: TeamId;
  text: string;
  timestamp: number;
  isSystem?: boolean;
}

export interface CustomMatchSettings {
  maxPerTeam: number;
  targetKills: number;
  roundDurationSec: number;
  botDifficulty: BotDifficulty;
  simSpeed: 1 | 1.5 | 2;
  paused: boolean;
}

export interface PracticeSettings {
  zeroCooldown: boolean;
  infiniteAmmo: boolean;
  enemyActive: boolean;
  dps: number;
  totalDamage: number;
  dummyCount: number;
}

export type PracticeAction =
  | { kind: 'full_heal' }
  | { kind: 'fill_ult' }
  | { kind: 'switch_hero'; character: CharacterId }
  | { kind: 'toggle_zero_cd' }
  | { kind: 'toggle_inf_ammo' }
  | { kind: 'toggle_dummy_attack' }
  | { kind: 'reset_dps' }
  | { kind: 'spawn_dummy' };

export type ChaosModifierId =
  | 'none'
  | 'ricochet'
  | 'speed_boost'
  | 'double_damage'
  | 'infinite_ammo'
  | 'destructible_walls';

export type AbilityComponentType =
  | 'projectile'
  | 'melee_arc'
  | 'dash'
  | 'area'
  | 'shield'
  | 'summon'
  | 'beam'
  | 'buff';

export type StatusEffectKind =
  | 'none'
  | 'slow'
  | 'stun'
  | 'knockback'
  | 'burn'
  | 'marked'
  | 'pull'
  | 'vortex'
  | 'invuln'
  | 'unstoppable'
  | 'thorn'
  | 'scope'
  | 'bullet_storm'
  | 'haste';

export type EmoteId = 'gg' | 'wp' | 'laugh' | 'taunt' | 'danger' | 'fire';

export type MedalTier = 'MVP' | 'MVP_LOSS' | 'GOLD' | 'SILVER' | 'BRONZE';

export interface ActiveEmoteSnapshot {
  id: string;
  emoteId: EmoteId;
  label: string;
  timeLeft: number;
}

export interface AbilityStatusConfig {
  kind: StatusEffectKind;
  duration: number;
  value?: number;
}

export interface AbilityConfig {
  id: string;
  name: string;
  description: string;
  type: AbilityComponentType;
  damage: number;
  heal: number;
  range: number;
  radius: number;
  cast_time: number;
  duration: number;
  cooldown: number;
  ult_cost: number;
  status: AbilityStatusConfig | null;
  pierce_walls: boolean;
  projectile_speed: number;
  ammo: number;
  reload: number;

  // Modular component tuning fields (data-driven)
  pattern?:
    | 'linear'
    | 'spread'
    | 'burst'
    | 'lob'
    | 'boomerang'
    | 'sticky'
    | 'charge'
    | 'carpet'
    | 'blink'
    | 'recoil_jump';
  count?: number;
  spread_deg?: number;
  cone_deg?: number;
  bounces?: number;
  pierce_players?: boolean;
  min_range?: number;
  flight_time?: number;
  tick_interval?: number;
  follow_owner?: boolean;
  move_speed?: number;
  summon_kind?: 'turret' | 'mine' | 'ice_wall' | 'dome';
  max_summons?: number;
  delay_detonate?: number;
  reflect_projectiles?: boolean;
  blocks_projectiles?: boolean;
  lifesteal_ratio?: number;
  reflect_damage_ratio?: number;
  speed_mult?: number;
  range_mult?: number;
  fire_rate_mult?: number;
  execute_bonus_max?: number;
  charge_max_sec?: number;
  charge_damage_mult?: number;
  charge_range_mult?: number;
  telegraph_color?: string;
}

export interface CharacterConfig {
  id: CharacterId;
  name: string;
  role: HeroRole;
  title: string;
  summary: string;
  color: string;
  accentColor: string;
  radius: number;
  maxHp: number;
  moveSpeed: number;
  maxAmmo: number;
  reloadSec: number;
  fireCooldownSec: number;
  ultCost: number;
  attack: AbilityConfig;
  skill: AbilityConfig;
  ultimate: AbilityConfig;
}

export interface ModeConfig {
  id: ModeId;
  name: string;
  description: string;
  minPlayers: number;
  maxPlayers: number;
  teams: number;
  bestOf: number;
  roundDurationSec: number;
  respawnSec: number;
  targetKills: number;
  targetCaptureSec: number;
  attackerRespawnWaveSec: number;
  defenderRespawnSec: number;
  modifierIntervalSec: number;
  modifiers?: ChaosModifierId[];
}

export interface WallDef {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  destructible: boolean;
  maxHp: number;
}

export interface BushDef {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface MapConfig {
  id: string;
  name: string;
  description: string;
  width: number;
  depth: number;
  objective: {
    x: number;
    z: number;
    radius: number;
  };
  spawns: {
    teamA: Array<{ x: number; z: number }>;
    teamB: Array<{ x: number; z: number }>;
    ffa: Array<{ x: number; z: number }>;
  };
  walls: WallDef[];
  bushes: BushDef[];
}

export interface GameConfigsPayload {
  configVersion: string;
  characters: Record<CharacterId, CharacterConfig>;
  modes: Record<ModeId, ModeConfig>;
  maps: Record<string, MapConfig>;
}

export interface PlayerInput {
  seq: number;
  moveX: number;
  moveZ: number;
  aimX: number;
  aimZ: number;
  fire: boolean;
  skill: boolean;
  ult: boolean;
  spell?: boolean;
}

export interface PlayerSnapshot {
  id: string;
  name: string;
  isBot: boolean;
  isSpectator?: boolean;
  isDummy?: boolean;
  team: TeamId;
  character: CharacterId;
  x: number;
  z: number;
  vx: number;
  vz: number;
  aimAngle: number;
  hp: number;
  maxHp: number;
  ammo: number;
  maxAmmo: number;
  reloadProgress: number;
  skillCooldown: number;
  skillMaxCooldown: number;
  battleSpell?: BattleSpellId;
  spellCooldown?: number;
  spellMaxCooldown?: number;
  ultCharge: number;
  ultCost: number;
  alive: boolean;
  respawnTimer: number;
  inBush: boolean;
  dashing: boolean;
  shieldActive: boolean;
  shieldConeDeg: number;
  chargeRatio: number;
  castingSlot: 'attack' | 'skill' | 'ultimate' | null;
  castingProgress: number;
  statuses: StatusEffectKind[];
  activeEmote: ActiveEmoteSnapshot | null;
  kills: number;
  deaths: number;
  assists: number;
  damageDealt: number;
  healingDone: number;
  killStreak: number;
  rating: number;
  medal: MedalTier | null;
  mvpBadge?: string;
}

export interface ProjectileSnapshot {
  id: string;
  ownerId: string;
  team: TeamId;
  kind: 'pellet' | 'bolt' | 'rail' | 'grenade' | 'orb' | 'arrow' | 'boomerang' | 'sticky' | 'flask';
  color: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  targetX?: number;
  targetZ?: number;
  aoeRadius?: number;
  progress?: number;
}

export interface ZoneSnapshot {
  id: string;
  ownerId: string;
  team: TeamId;
  kind: 'burn' | 'heal' | 'gravity' | 'electric' | 'tornado' | 'ring_fire' | 'poison';
  x: number;
  z: number;
  radius: number;
  color: string;
  timeLeft: number;
}

export interface SummonSnapshot {
  id: string;
  ownerId: string;
  team: TeamId;
  kind: 'turret' | 'mine' | 'ice_wall' | 'dome';
  x: number;
  z: number;
  angle: number;
  radius: number;
  w?: number;
  d?: number;
  hp: number;
  maxHp: number;
  armed: boolean;
  timeLeft: number;
}

export interface BeamSnapshot {
  id: string;
  ownerId: string;
  team: TeamId;
  x: number;
  z: number;
  angle: number;
  range: number;
  width: number;
  color: string;
}

export interface TelegraphSnapshot {
  id: string;
  shape: 'circle' | 'cone' | 'line';
  x: number;
  z: number;
  radius: number;
  angle: number;
  coneDeg?: number;
  range?: number;
  progress: number;
  color: string;
}

export interface WallState {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  destructible: boolean;
  hp: number;
  maxHp: number;
  destroyed: boolean;
}

export interface CombatEventNotice {
  id: string;
  kind: 'hit' | 'heal' | 'kill' | 'explosion' | 'dash' | 'modifier' | 'slash' | 'cast' | 'announcement' | 'emote';
  x: number;
  z: number;
  value?: number;
  color?: string;
  text?: string;
  actorId?: string;
  abilitySlot?: 'attack' | 'skill' | 'ultimate';
  angle?: number;
  coneDeg?: number;
  range?: number;
  title?: string;
  subtext?: string;
  killerName?: string;
  victimName?: string;
  killerHero?: CharacterId;
  victimHero?: CharacterId;
  assistNames?: string[];
  tier?: 'first_blood' | 'double' | 'triple' | 'maniac' | 'savage' | 'spree' | 'shutdown' | 'ult' | 'mutator';
}

export interface RoomPlayerLobby {
  id: string;
  name: string;
  isBot: boolean;
  isSpectator?: boolean;
  team: TeamId;
  character: CharacterId;
  battleSpell?: BattleSpellId;
  ready: boolean;
  connected: boolean;
}

export interface RoomStateSnapshot {
  roomCode: string;
  phase: 'lobby' | 'playing' | 'round_over' | 'match_over';
  mode: ModeId;
  mapId: string;
  configVersion: string;
  hostId: string;
  players: RoomPlayerLobby[];
  roundNumber: number;
  totalRounds: number;
  roundScores: { A: number; B: number };
  halfNumber: number;
  attackingTeam: 'A' | 'B';
  captureProgress: { A: number; B: number };
  halfTimes: { A: number; B: number };
  kills: { A: number; B: number };
  timeLeftSec: number;
  activeModifier: ChaosModifierId;
  nextModifierInSec: number;
  roundWinner: string | null;
  roundEndReason: string | null;
  matchWinner: string | null;
  actorSnapshots: PlayerSnapshot[];
  projectiles: ProjectileSnapshot[];
  zones: ZoneSnapshot[];
  summons: SummonSnapshot[];
  beams: BeamSnapshot[];
  telegraphs: TelegraphSnapshot[];
  wallsVersion?: number;
  walls?: WallState[];
  playersVersion?: number;
  customSettings?: CustomMatchSettings;
  practiceSettings?: PracticeSettings;
  chatMessages?: LobbyChatMessage[];
  lastInputSeq?: Record<string, number>;
  serverTime?: number;
  events: CombatEventNotice[];
}

export interface RoomSummary {
  roomCode: string;
  mode: ModeId;
  mapId: string;
  phase: RoomStateSnapshot['phase'];
  playerCount: number;
  maxPlayers: number;
  spectatorCount?: number;
}

export type ClientMessage =
  | { type: 'list_rooms' }
  | { type: 'ping'; t: number }
  | { type: 'create_room'; playerName: string; mode: ModeId; mapId: string; character: CharacterId; battleSpell?: BattleSpellId; asSpectator?: boolean }
  | { type: 'join_room'; roomCode: string; playerName: string; character: CharacterId; battleSpell?: BattleSpellId; asSpectator?: boolean }
  | { type: 'leave_room' }
  | { type: 'set_selection'; character?: CharacterId; battleSpell?: BattleSpellId; team?: TeamId; mode?: ModeId; mapId?: string; ready?: boolean }
  | { type: 'set_spectator'; isSpectator: boolean }
  | { type: 'add_bot'; team?: TeamId; character?: CharacterId }
  | { type: 'remove_bot'; botId: string }
  | { type: 'fill_bots' }
  | { type: 'swap_sides' }
  | { type: 'update_custom_settings'; settings: Partial<Pick<CustomMatchSettings, 'maxPerTeam' | 'targetKills' | 'roundDurationSec' | 'botDifficulty'>> }
  | { type: 'lobby_chat'; text: string }
  | { type: 'practice_action'; action: PracticeAction }
  | { type: 'set_sim_speed'; speed: 1 | 1.5 | 2 }
  | { type: 'toggle_pause' }
  | { type: 'start_match' }
  | { type: 'next_round' }
  | { type: 'return_lobby' }
  | { type: 'emote'; emoteId: EmoteId }
  | { type: 'input'; input: PlayerInput };

export type ServerMessage =
  | { type: 'welcome'; playerId: string; config: GameConfigsPayload; lanUrls: string[] }
  | { type: 'pong'; t: number; serverTime: number }
  | { type: 'rooms_list'; rooms: RoomSummary[] }
  | { type: 'room_state'; state: RoomStateSnapshot }
  | { type: 'config_updated'; config: GameConfigsPayload }
  | { type: 'error'; message: string };
