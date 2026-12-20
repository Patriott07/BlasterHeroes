import type { WebSocket } from 'ws';
import type {
  AbilityConfig,
  AbilityStatusConfig,
  BattleSpellId,
  CharacterConfig,
  CharacterId,
  CombatEventNotice,
  EmoteId,
  GameConfigsPayload,
  MapConfig,
  MedalTier,
  PlayerInput,
  ProjectileSnapshot,
  StatusEffectKind,
  TeamId,
  TelegraphSnapshot,
  WallState,
} from '../shared/types.ts';
import type { EventLogEntry } from './logger.ts';

export type AbilitySlot = 'attack' | 'skill' | 'ultimate';

export interface ActiveStatus {
  kind: StatusEffectKind;
  timeLeft: number;
  value: number;
  sourceId: string;
  tickAccum: number;
}

export interface SimPlayer {
  id: string;
  name: string;
  isBot: boolean;
  isSpectator: boolean;
  isDummy: boolean;
  team: TeamId;
  character: CharacterId;
  ready: boolean;
  connected: boolean;
  ws: WebSocket | null;

  x: number;
  z: number;
  vx: number;
  vz: number;
  aimAngle: number;
  hp: number;
  maxHp: number;
  ammo: number;
  maxAmmo: number;
  reloadTimer: number;
  fireCooldown: number;
  skillCooldown: number;
  skillMaxCooldown: number;
  battleSpell: BattleSpellId;
  spellCooldown: number;
  spellMaxCooldown: number;
  ultCharge: number;
  ultCost: number;
  alive: boolean;
  respawnTimer: number;
  inBush: boolean;

  // Charge attack (Orion)
  charging: boolean;
  chargeSec: number;
  prevFireHeld: boolean;

  // Burst fire queue (Vex)
  burstQueue: Array<{ delay: number; angle: number; cfg: AbilityConfig; slot: AbilitySlot }>;

  // Directional shield (Bastion)
  shieldTimer: number;
  shieldConeDeg: number;

  // Dash / Movement override
  dashTimer: number;
  dashDirX: number;
  dashDirZ: number;
  dashSpeed: number;
  dashDamage: number;
  dashStatus: AbilityStatusConfig | null;
  dashSlot: AbilitySlot;
  dashAbilityId: string;
  dashHitIds: Set<string>;

  // Statuses
  statuses: ActiveStatus[];
  lifestealRatio: number;
  reflectRatio: number;
  rangeMult: number;
  fireRateMult: number;

  input: PlayerInput;

  botStrafeDir: number;
  botStrafeTimer: number;

  // Telemetry & ML-style scoring
  kills: number;
  deaths: number;
  assists: number;
  damageDealt: number;
  damageTaken: number;
  healingDone: number;
  killStreak: number;
  multiKillCount: number;
  multiKillTimer: number;
  recentDamagers: Map<string, number>;
  activeEmote: { id: string; emoteId: EmoteId; label: string; timeLeft: number } | null;
  emoteCooldown: number;
  medal: MedalTier | null;
  mvpBadge?: string;
  shotsFired: number;
  shotsHit: number;
  skillUses: number;
  skillHits: number;
  ultUses: number;
  ultHits: number;
  ultDamage: number;
  timeToFirstUltSec: number | null;
  timeAliveSec: number;
}

export interface SimProjectile {
  id: string;
  ownerId: string;
  team: TeamId;
  slot: AbilitySlot;
  abilityId: string;
  kind: ProjectileSnapshot['kind'];
  color: string;
  x: number;
  y: number;
  z: number;
  startX: number;
  startZ: number;
  targetX: number;
  targetZ: number;
  vx: number;
  vz: number;
  radius: number;
  damage: number;
  aoeRadius: number;
  traveled: number;
  maxRange: number;
  elapsed: number;
  flightTime: number;
  bouncesLeft: number;
  pierceWalls: boolean;
  piercePlayers: boolean;
  hitPlayerIds: Set<string>;
  status: AbilityStatusConfig | null;
  executeBonusMax: number;

  // Special projectile behaviors
  isBoomerang?: boolean;
  returning?: boolean;
  isSticky?: boolean;
  stuckToPlayerId?: string | null;
  stuckOffsetX?: number;
  stuckOffsetZ?: number;
  detonateTimer?: number;
  spawnZoneOnImpact?: boolean;
  zoneDuration?: number;
}

export interface SimZone {
  id: string;
  ownerId: string;
  team: TeamId;
  slot: AbilitySlot;
  abilityId: string;
  kind: 'burn' | 'heal' | 'gravity' | 'electric' | 'tornado' | 'ring_fire' | 'poison';
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  color: string;
  timeLeft: number;
  tickInterval: number;
  tickAccum: number;
  damage: number;
  heal: number;
  status: AbilityStatusConfig | null;
  followOwner: boolean;
}

export interface SimSummon {
  id: string;
  ownerId: string;
  team: TeamId;
  slot: AbilitySlot;
  abilityId: string;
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
  armTimer: number;
  timeLeft: number;
  tickInterval: number;
  tickAccum: number;
  damage: number;
  range: number;
  projectileSpeed: number;
  explodeRadius: number;
}

export interface SimBeam {
  id: string;
  ownerId: string;
  team: TeamId;
  slot: AbilitySlot;
  abilityId: string;
  x: number;
  z: number;
  angle: number;
  range: number;
  width: number;
  color: string;
  timeLeft: number;
  tickInterval: number;
  tickAccum: number;
  dps: number;
}

export interface SimPendingCast {
  id: string;
  ownerId: string;
  team: TeamId;
  slot: AbilitySlot;
  cfg: AbilityConfig;
  shape: TelegraphSnapshot['shape'];
  x: number;
  z: number;
  angle: number;
  elapsed: number;
  castTime: number;
  color: string;
}

export interface AbilityWorldContext {
  configs: GameConfigsPayload;
  map: MapConfig;
  players: Map<string, SimPlayer>;
  walls: WallState[];
  projectiles: SimProjectile[];
  zones: SimZone[];
  summons: SimSummon[];
  beams: SimBeam[];
  pendingCasts: SimPendingCast[];
  roundElapsedSec: number;
  currentMatchId: string;
  damageMult: number;
  ricochetActive: boolean;
  nextProjId: () => string;
  nextEntityId: (prefix: string) => string;
  pushEvent: (ev: CombatEventNotice) => void;
  pushLog: (entry: EventLogEntry) => void;
  applyDamage: (
    attacker: SimPlayer | undefined,
    target: SimPlayer,
    rawDmg: number,
    slot: AbilitySlot,
    abilityId: string,
    status: AbilityStatusConfig | null,
    executeBonusMax?: number,
  ) => void;
  applyHeal: (healer: SimPlayer | undefined, target: SimPlayer, amount: number) => void;
  resolveWalls: (player: SimPlayer, radius: number) => void;
}

export function hasStatus(player: SimPlayer, kind: StatusEffectKind): boolean {
  return player.statuses.some((s) => s.kind === kind && s.timeLeft > 0);
}

export function addOrRefreshStatus(
  target: SimPlayer,
  status: AbilityStatusConfig,
  sourceId: string,
): void {
  if (!status || status.kind === 'none') return;
  const isCC =
    status.kind === 'slow' ||
    status.kind === 'stun' ||
    status.kind === 'knockback' ||
    status.kind === 'pull' ||
    status.kind === 'vortex';
  if (isCC && (hasStatus(target, 'unstoppable') || hasStatus(target, 'invuln'))) {
    return;
  }

  const existing = target.statuses.find((s) => s.kind === status.kind);
  if (existing) {
    existing.timeLeft = Math.max(existing.timeLeft, status.duration);
    existing.value = status.value ?? existing.value;
    existing.sourceId = sourceId;
  } else {
    target.statuses.push({
      kind: status.kind,
      timeLeft: status.duration,
      value: status.value ?? 0,
      sourceId,
      tickAccum: 0,
    });
  }
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function executeAbility(
  ctx: AbilityWorldContext,
  player: SimPlayer,
  charCfg: CharacterConfig,
  cfg: AbilityConfig,
  slot: AbilitySlot,
  aimX: number,
  aimZ: number,
  chargeRatio = 1,
): void {
  const angle = Math.atan2(aimZ - player.z, aimX - player.x);
  const effectiveAimX = aimX;
  const effectiveAimZ = aimZ;

  // Log skill / ult usage event
  if (slot === 'skill') {
    player.skillUses++;
    ctx.pushLog({
      configVersion: ctx.configs.configVersion,
      matchId: ctx.currentMatchId,
      tSec: ctx.roundElapsedSec,
      eventType: 'skill',
      abilityId: cfg.id,
      actorId: player.id,
      targetId: cfg.type,
      value: 1,
      posX: player.x,
      posZ: player.z,
    });
  } else if (slot === 'ultimate') {
    player.ultUses++;
    ctx.pushLog({
      configVersion: ctx.configs.configVersion,
      matchId: ctx.currentMatchId,
      tSec: ctx.roundElapsedSec,
      eventType: 'ult',
      abilityId: cfg.id,
      actorId: player.id,
      targetId: cfg.type,
      value: 1,
      posX: player.x,
      posZ: player.z,
    });
  }

  // Visual anticipation / activation cue for client 3D rig & overhead pop
  ctx.pushEvent({
    id: ctx.nextEntityId('castfx'),
    kind: 'cast',
    actorId: player.id,
    abilitySlot: slot,
    x: player.x,
    z: player.z,
    angle,
    range: cfg.range,
    value: cfg.radius,
    color: cfg.telegraph_color ?? charCfg.color,
    text: slot === 'attack' ? undefined : cfg.name,
  });

  // If ability has a windup telegraph (`cast_time > 0`), schedule pending cast
  if (cfg.cast_time > 0) {
    const rawDist = Math.hypot(effectiveAimX - player.x, effectiveAimZ - player.z);
    const clampedDist = cfg.range > 0 ? Math.min(cfg.range, rawDist) : 0;
    const tx = cfg.range > 0 ? player.x + Math.cos(angle) * clampedDist : player.x;
    const tz = cfg.range > 0 ? player.z + Math.sin(angle) * clampedDist : player.z;

    let shape: TelegraphSnapshot['shape'] = 'circle';
    if (cfg.type === 'melee_arc') shape = 'cone';
    else if (cfg.type === 'dash' || cfg.type === 'beam' || cfg.pattern === 'carpet' || cfg.pierce_walls) {
      if (cfg.type === 'area' && cfg.pattern !== 'carpet') shape = 'circle';
      else shape = 'line';
    }

    ctx.pendingCasts.push({
      id: ctx.nextEntityId('cast'),
      ownerId: player.id,
      team: player.team,
      slot,
      cfg,
      shape,
      x: tx,
      z: tz,
      angle,
      elapsed: 0,
      castTime: cfg.cast_time,
      color: cfg.telegraph_color ?? charCfg.color,
    });
    return;
  }

  resolveAbilityImmediate(ctx, player, charCfg, cfg, slot, effectiveAimX, effectiveAimZ, angle, chargeRatio);
}

export function resolveAbilityImmediate(
  ctx: AbilityWorldContext,
  player: SimPlayer,
  charCfg: CharacterConfig,
  cfg: AbilityConfig,
  slot: AbilitySlot,
  aimX: number,
  aimZ: number,
  angle: number,
  chargeRatio = 1,
): void {
  const rangeBonus = slot === 'attack' ? player.rangeMult : 1;

  // 1. PROJECTILE COMPONENT
  if (cfg.type === 'projectile') {
    const pattern = cfg.pattern ?? 'linear';
    const bounces = (cfg.bounces ?? 0) + (ctx.ricochetActive ? 1 : 0);

    if (pattern === 'lob') {
      const rawDist = Math.hypot(aimX - player.x, aimZ - player.z);
      const minR = cfg.min_range ?? 1.5;
      const maxR = cfg.range * rangeBonus;
      const dist = Math.max(minR, Math.min(maxR, rawDist || maxR * 0.6));
      const tx = player.x + Math.cos(angle) * dist;
      const tz = player.z + Math.sin(angle) * dist;
      ctx.projectiles.push({
        id: ctx.nextProjId(),
        ownerId: player.id,
        team: player.team,
        slot,
        abilityId: cfg.id,
        kind: cfg.duration > 0 ? 'flask' : 'grenade',
        color: charCfg.color,
        x: player.x,
        y: 0.9,
        z: player.z,
        startX: player.x,
        startZ: player.z,
        targetX: tx,
        targetZ: tz,
        vx: 0,
        vz: 0,
        radius: 0.24,
        damage: cfg.damage,
        aoeRadius: cfg.radius || 2.0,
        traveled: 0,
        maxRange: dist,
        elapsed: 0,
        flightTime: cfg.flight_time ?? 0.65,
        bouncesLeft: 0,
        pierceWalls: true,
        piercePlayers: false,
        hitPlayerIds: new Set(),
        status: cfg.status,
        executeBonusMax: 0,
        spawnZoneOnImpact: cfg.duration > 0,
        zoneDuration: cfg.duration,
      });
      return;
    }

    if (pattern === 'boomerang') {
      const dist = cfg.range * rangeBonus;
      const tx = player.x + Math.cos(angle) * dist;
      const tz = player.z + Math.sin(angle) * dist;
      ctx.projectiles.push({
        id: ctx.nextProjId(),
        ownerId: player.id,
        team: player.team,
        slot,
        abilityId: cfg.id,
        kind: 'boomerang',
        color: charCfg.color,
        x: player.x,
        y: 0.85,
        z: player.z,
        startX: player.x,
        startZ: player.z,
        targetX: tx,
        targetZ: tz,
        vx: Math.cos(angle) * cfg.projectile_speed,
        vz: Math.sin(angle) * cfg.projectile_speed,
        radius: cfg.radius || 0.38,
        damage: cfg.damage,
        aoeRadius: 0,
        traveled: 0,
        maxRange: dist,
        elapsed: 0,
        flightTime: cfg.flight_time ?? 1.05,
        bouncesLeft: 0,
        pierceWalls: true,
        piercePlayers: true,
        hitPlayerIds: new Set(),
        status: cfg.status,
        executeBonusMax: 0,
        isBoomerang: true,
        returning: false,
      });
      return;
    }

    if (pattern === 'sticky') {
      spawnLinearProjectile(ctx, player, charCfg, cfg, slot, angle, {
        kind: 'sticky',
        radius: 0.24,
        aoeRadius: cfg.radius || 2.4,
        range: cfg.range * rangeBonus,
        isSticky: true,
        detonateTimer: cfg.delay_detonate ?? 1.5,
      });
      return;
    }

    if (pattern === 'burst') {
      const count = cfg.count ?? 3;
      for (let i = 0; i < count; i++) {
        if (i === 0) {
          spawnLinearProjectile(ctx, player, charCfg, cfg, slot, angle, {
            kind: 'bolt',
            bounces,
            range: cfg.range * rangeBonus,
          });
        } else {
          player.burstQueue.push({
            delay: i * 0.065,
            angle,
            cfg,
            slot,
          });
        }
      }
      return;
    }

    if (pattern === 'charge') {
      const dmgMult = 1 + ((cfg.charge_damage_mult ?? 2.4) - 1) * chargeRatio;
      const rngMult = 1 + ((cfg.charge_range_mult ?? 2.0) - 1) * chargeRatio;
      spawnLinearProjectile(ctx, player, charCfg, cfg, slot, angle, {
        kind: chargeRatio > 0.65 ? 'rail' : 'bolt',
        damage: Math.round(cfg.damage * dmgMult),
        range: cfg.range * rngMult * rangeBonus,
        speed: cfg.projectile_speed + 8 * chargeRatio,
        radius: cfg.radius + 0.08 * chargeRatio,
        bounces,
      });
      return;
    }

    // Spread or linear
    const count = Math.max(1, cfg.count ?? 1);
    const spreadRad = ((cfg.spread_deg ?? 0) * Math.PI) / 180;
    const kind: ProjectileSnapshot['kind'] =
      cfg.pierce_walls
        ? 'rail'
        : (cfg.bounces ?? 0) > 0 || (cfg.count ?? 1) >= 7
          ? 'arrow'
          : cfg.radius >= 0.3
            ? 'orb'
            : count >= 4
              ? 'pellet'
              : 'bolt';

    for (let i = 0; i < count; i++) {
      const offset = count === 1 ? 0 : (i / (count - 1) - 0.5) * spreadRad;
      spawnLinearProjectile(ctx, player, charCfg, cfg, slot, angle + offset, {
        kind,
        bounces,
        range: cfg.range * rangeBonus,
      });
    }
    return;
  }

  // 2. MELEE ARC / CONE COMPONENT (Rex cleave, Ember flame, Magna pull, Gale gust)
  if (cfg.type === 'melee_arc') {
    const coneDeg = cfg.cone_deg ?? 90;
    const halfCone = ((coneDeg * Math.PI) / 180) * 0.5;
    const reach = cfg.range * rangeBonus;

    ctx.pushEvent({
      id: ctx.nextEntityId('slash'),
      kind: 'slash',
      actorId: player.id,
      abilitySlot: slot,
      x: player.x,
      z: player.z,
      angle,
      coneDeg,
      range: reach,
      value: reach,
      color: cfg.telegraph_color ?? charCfg.color,
    });

    // Reflect enemy projectiles (Gale Gust)
    if (cfg.reflect_projectiles) {
      for (const proj of ctx.projectiles) {
        if (proj.ownerId === player.id) continue;
        if (player.team !== 'FFA' && proj.team === player.team) continue;
        if (proj.kind === 'grenade' || proj.kind === 'flask') continue;
        const dx = proj.x - player.x;
        const dz = proj.z - player.z;
        const d = Math.hypot(dx, dz);
        if (d <= reach) {
          const angDiff = Math.abs(normalizeAngle(Math.atan2(dz, dx) - angle));
          if (angDiff <= halfCone) {
            proj.ownerId = player.id;
            proj.team = player.team;
            proj.vx *= -1.15;
            proj.vz *= -1.15;
            proj.traveled = 0;
            proj.hitPlayerIds.clear();
          }
        }
      }
    }

    let hitAny = false;
    for (const target of ctx.players.values()) {
      if (!target.alive || target.isSpectator || target.id === player.id) continue;
      if (player.team !== 'FFA' && target.team === player.team) continue;
      const tr = ctx.configs.characters[target.character].radius;
      const dx = target.x - player.x;
      const dz = target.z - player.z;
      const d = Math.hypot(dx, dz);
      if (d <= reach + tr) {
        const angDiff = Math.abs(normalizeAngle(Math.atan2(dz, dx) - angle));
        if (angDiff <= halfCone || d <= charCfg.radius + tr + 0.3) {
          hitAny = true;
          // Apply pull / knockback displacement
          if (cfg.status?.kind === 'pull') {
            const pullForce = cfg.status.value ?? 4.5;
            const dist = Math.max(0.1, d);
            const moveAmt = Math.min(dist - 1.2, pullForce);
            if (moveAmt > 0 && !hasStatus(target, 'unstoppable') && !hasStatus(target, 'invuln')) {
              target.x -= (dx / dist) * moveAmt;
              target.z -= (dz / dist) * moveAmt;
              ctx.resolveWalls(target, tr);
            }
          } else if (cfg.status?.kind === 'knockback') {
            const kb = cfg.status.value ?? 4.5;
            const dist = Math.max(0.1, d);
            if (!hasStatus(target, 'unstoppable') && !hasStatus(target, 'invuln')) {
              target.x += (dx / dist) * kb * 0.65;
              target.z += (dz / dist) * kb * 0.65;
              ctx.resolveWalls(target, tr);
            }
          }
          ctx.applyDamage(player, target, cfg.damage * ctx.damageMult, slot, cfg.id, cfg.status);
        }
      }
    }
    if (hitAny && slot === 'attack') {
      player.shotsHit++;
    }
    return;
  }

  // 3. DASH / BLINK / RECOIL JUMP COMPONENT
  if (cfg.type === 'dash') {
    const pattern = cfg.pattern ?? 'dash';
    if (pattern === 'blink') {
      const dist = Math.min(cfg.range, Math.hypot(aimX - player.x, aimZ - player.z) || cfg.range);
      // Step along ray to find furthest non-wall spot
      const steps = 10;
      let validX = player.x;
      let validZ = player.z;
      for (let i = 1; i <= steps; i++) {
        const testX = player.x + Math.cos(angle) * (dist * (i / steps));
        const testZ = player.z + Math.sin(angle) * (dist * (i / steps));
        const hw = ctx.map.width * 0.5 - charCfg.radius;
        const hd = ctx.map.depth * 0.5 - charCfg.radius;
        if (Math.abs(testX) > hw || Math.abs(testZ) > hd) break;
        const inWall = ctx.walls.some(
          (w) =>
            !w.destroyed &&
            Math.abs(testX - w.x) < w.w * 0.5 + charCfg.radius * 0.6 &&
            Math.abs(testZ - w.z) < w.d * 0.5 + charCfg.radius * 0.6,
        );
        if (!inWall) {
          validX = testX;
          validZ = testZ;
        }
      }
      ctx.pushEvent({ id: ctx.nextEntityId('dash'), kind: 'dash', x: player.x, z: player.z, color: charCfg.color });
      player.x = validX;
      player.z = validZ;
      ctx.resolveWalls(player, charCfg.radius);
      ctx.pushEvent({ id: ctx.nextEntityId('dash'), kind: 'dash', x: player.x, z: player.z, color: charCfg.color });
      return;
    }

    if (pattern === 'recoil_jump') {
      // Fire shot forward while dashing backward
      spawnLinearProjectile(ctx, player, charCfg, cfg, slot, angle, {
        kind: 'bolt',
        range: 10.5,
      });
      player.dashTimer = cfg.duration || 0.22;
      player.dashDirX = -Math.cos(angle);
      player.dashDirZ = -Math.sin(angle);
      player.dashSpeed = cfg.range / Math.max(0.05, player.dashTimer);
      player.dashDamage = 0;
      player.dashStatus = null;
      player.dashSlot = slot;
      player.dashAbilityId = cfg.id;
      player.dashHitIds.clear();
      return;
    }

    // Standard dash or Vex roll (direction of movement if moving, else aim)
    let dirX = Math.cos(angle);
    let dirZ = Math.sin(angle);
    if (cfg.status?.kind === 'invuln') {
      const mvLen = Math.hypot(player.input.moveX, player.input.moveZ);
      if (mvLen > 0.1) {
        dirX = player.input.moveX / mvLen;
        dirZ = player.input.moveZ / mvLen;
      }
      addOrRefreshStatus(player, cfg.status, player.id);
    }

    player.dashTimer = cfg.duration || 0.3;
    player.dashDirX = dirX;
    player.dashDirZ = dirZ;
    player.dashSpeed = cfg.projectile_speed || cfg.range / Math.max(0.05, player.dashTimer);
    player.dashDamage = cfg.damage;
    player.dashStatus = cfg.status;
    player.dashSlot = slot;
    player.dashAbilityId = cfg.id;
    player.dashHitIds.clear();
    return;
  }

  // 4. AREA COMPONENT (Instant blast, Carpet Bombing, Persistent Zones)
  if (cfg.type === 'area') {
    const rawDist = Math.hypot(aimX - player.x, aimZ - player.z);
    const clampedDist = cfg.range > 0 ? Math.min(cfg.range, rawDist) : 0;
    const tx = cfg.range > 0 ? player.x + Math.cos(angle) * clampedDist : player.x;
    const tz = cfg.range > 0 ? player.z + Math.sin(angle) * clampedDist : player.z;

    if (cfg.pattern === 'carpet') {
      const count = cfg.count ?? 5;
      const stepDist = cfg.range / count;
      for (let i = 0; i < count; i++) {
        const bx = player.x + Math.cos(angle) * (1.8 + stepDist * i);
        const bz = player.z + Math.sin(angle) * (1.8 + stepDist * i);
        ctx.pendingCasts.push({
          id: ctx.nextEntityId('carpet'),
          ownerId: player.id,
          team: player.team,
          slot,
          cfg: { ...cfg, pattern: 'linear', cast_time: 0, duration: 0 },
          shape: 'circle',
          x: bx,
          z: bz,
          angle,
          elapsed: -i * 0.18,
          castTime: 0.25,
          color: cfg.telegraph_color ?? charCfg.color,
        });
      }
      return;
    }

    // Persistent Zone (Gravity Field, Ring of Fire, Mending Puddle, Arc Field, Tornado)
    if (cfg.duration > 0) {
      let zoneKind: SimZone['kind'] = 'burn';
      if (cfg.heal > 0) zoneKind = 'heal';
      else if (cfg.status?.kind === 'vortex' && (cfg.move_speed ?? 0) > 0) zoneKind = 'tornado';
      else if (cfg.status?.kind === 'vortex') zoneKind = 'gravity';
      else if (cfg.status?.kind === 'stun') zoneKind = 'electric';
      else if (cfg.follow_owner) zoneKind = 'ring_fire';

      const spd = cfg.move_speed ?? 0;
      ctx.zones.push({
        id: ctx.nextEntityId('zone'),
        ownerId: player.id,
        team: player.team,
        slot,
        abilityId: cfg.id,
        kind: zoneKind,
        x: tx,
        z: tz,
        vx: Math.cos(angle) * spd,
        vz: Math.sin(angle) * spd,
        radius: cfg.radius,
        color: cfg.telegraph_color ?? charCfg.color,
        timeLeft: cfg.duration,
        tickInterval: cfg.tick_interval ?? 0.5,
        tickAccum: 0,
        damage: cfg.damage,
        heal: cfg.heal,
        status: cfg.status,
        followOwner: Boolean(cfg.follow_owner),
      });
      return;
    }

    // Instant Area Blast (Ground Slam, Elixir Burst, Meteor, Carpet explosion)
    detonateArea(ctx, player, cfg, slot, tx, tz, cfg.radius, charCfg.color);
    return;
  }

  // 5. SHIELD COMPONENT (Bastion Shield Up)
  if (cfg.type === 'shield') {
    player.shieldTimer = cfg.duration;
    player.shieldConeDeg = cfg.cone_deg ?? 120;
    if (cfg.status) {
      addOrRefreshStatus(player, cfg.status, player.id);
    }
    return;
  }

  // 6. SUMMON COMPONENT (Mine, Turret, Ice Wall, Bulwark Dome)
  if (cfg.type === 'summon') {
    const kind = cfg.summon_kind ?? 'turret';
    const rawDist = Math.hypot(aimX - player.x, aimZ - player.z);
    const dist = cfg.range > 0 ? Math.min(cfg.range, rawDist || 2.5) : 0;
    const tx = cfg.range > 0 ? player.x + Math.cos(angle) * dist : player.x;
    const tz = cfg.range > 0 ? player.z + Math.sin(angle) * dist : player.z;

    // Cap active summons of same kind per owner
    const maxS = cfg.max_summons ?? 3;
    const existing = ctx.summons.filter((s) => s.ownerId === player.id && s.kind === kind);
    if (existing.length >= maxS) {
      const oldest = existing[0];
      const idx = ctx.summons.indexOf(oldest);
      if (idx >= 0) ctx.summons.splice(idx, 1);
    }

    if (kind === 'ice_wall') {
      ctx.summons.push({
        id: ctx.nextEntityId('sum'),
        ownerId: player.id,
        team: player.team,
        slot,
        abilityId: cfg.id,
        kind: 'ice_wall',
        x: tx,
        z: tz,
        angle: angle + Math.PI / 2,
        radius: 1.6,
        w: Math.abs(Math.cos(angle + Math.PI / 2)) * 3.4 + 0.9,
        d: Math.abs(Math.sin(angle + Math.PI / 2)) * 3.4 + 0.9,
        hp: 250,
        maxHp: 250,
        armed: true,
        armTimer: 0,
        timeLeft: cfg.duration,
        tickInterval: 1,
        tickAccum: 0,
        damage: 0,
        range: 0,
        projectileSpeed: 0,
        explodeRadius: 0,
      });
      return;
    }

    ctx.summons.push({
      id: ctx.nextEntityId('sum'),
      ownerId: player.id,
      team: player.team,
      slot,
      abilityId: cfg.id,
      kind,
      x: tx,
      z: tz,
      angle,
      radius: kind === 'dome' ? cfg.radius : 0.55,
      hp: kind === 'turret' ? 70 : 999,
      maxHp: kind === 'turret' ? 70 : 999,
      armed: kind !== 'mine',
      armTimer: kind === 'mine' ? 0.45 : 0,
      timeLeft: cfg.duration,
      tickInterval: cfg.tick_interval ?? 0.65,
      tickAccum: 0,
      damage: cfg.damage,
      range: cfg.range,
      projectileSpeed: cfg.projectile_speed || 22,
      explodeRadius: cfg.radius || 1.8,
    });
    return;
  }

  // 7. BEAM COMPONENT (Orion Laser Beam)
  if (cfg.type === 'beam') {
    ctx.beams.push({
      id: ctx.nextEntityId('beam'),
      ownerId: player.id,
      team: player.team,
      slot,
      abilityId: cfg.id,
      x: player.x,
      z: player.z,
      angle,
      range: cfg.range,
      width: cfg.radius || 0.85,
      color: cfg.telegraph_color ?? charCfg.color,
      timeLeft: cfg.duration,
      tickInterval: cfg.tick_interval ?? 0.2,
      tickAccum: 0,
      dps: cfg.damage,
    });
    return;
  }

  // 8. BUFF COMPONENT (Rex Unstoppable, Ember Thorn Aura, Kestrel Scope, Vex Bullet Storm)
  if (cfg.type === 'buff') {
    if (cfg.status) {
      addOrRefreshStatus(player, cfg.status, player.id);
    }
    if (cfg.lifesteal_ratio) player.lifestealRatio = cfg.lifesteal_ratio;
    if (cfg.reflect_damage_ratio) player.reflectRatio = cfg.reflect_damage_ratio;
    if (cfg.range_mult) player.rangeMult = cfg.range_mult;
    if (cfg.fire_rate_mult) player.fireRateMult = cfg.fire_rate_mult;
  }
}

export function spawnLinearProjectile(
  ctx: AbilityWorldContext,
  player: SimPlayer,
  charCfg: CharacterConfig,
  cfg: AbilityConfig,
  slot: AbilitySlot,
  angle: number,
  overrides: {
    kind?: ProjectileSnapshot['kind'];
    damage?: number;
    range?: number;
    speed?: number;
    radius?: number;
    bounces?: number;
    isSticky?: boolean;
    detonateTimer?: number;
    aoeRadius?: number;
  } = {},
): void {
  const startOffset = 0.72;
  const sx = player.x + Math.cos(angle) * startOffset;
  const sz = player.z + Math.sin(angle) * startOffset;
  const spd = overrides.speed ?? cfg.projectile_speed;
  ctx.projectiles.push({
    id: ctx.nextProjId(),
    ownerId: player.id,
    team: player.team,
    slot,
    abilityId: cfg.id,
    kind: overrides.kind ?? 'bolt',
    color: charCfg.color,
    x: sx,
    y: 0.9,
    z: sz,
    startX: sx,
    startZ: sz,
    targetX: sx,
    targetZ: sz,
    vx: Math.cos(angle) * spd,
    vz: Math.sin(angle) * spd,
    radius: overrides.radius ?? (cfg.radius || 0.15),
    damage: overrides.damage ?? cfg.damage,
    aoeRadius: overrides.aoeRadius ?? 0,
    traveled: 0,
    maxRange: overrides.range ?? cfg.range,
    elapsed: 0,
    flightTime: 0,
    bouncesLeft: overrides.bounces ?? 0,
    pierceWalls: cfg.pierce_walls,
    piercePlayers: Boolean(cfg.pierce_players),
    hitPlayerIds: new Set(),
    status: cfg.status,
    executeBonusMax: cfg.execute_bonus_max ?? 0,
    isSticky: overrides.isSticky,
    detonateTimer: overrides.detonateTimer,
  });
}

export function detonateArea(
  ctx: AbilityWorldContext,
  owner: SimPlayer | undefined,
  cfg: AbilityConfig,
  slot: AbilitySlot,
  cx: number,
  cz: number,
  radius: number,
  color: string,
): void {
  ctx.pushEvent({
    id: ctx.nextEntityId('exp'),
    kind: 'explosion',
    x: cx,
    z: cz,
    value: radius,
    color,
  });

  // Damage destructible walls
  for (const wall of ctx.walls) {
    if (wall.destroyed || !wall.destructible) continue;
    const wx = Math.max(wall.x - wall.w * 0.5, Math.min(cx, wall.x + wall.w * 0.5));
    const wz = Math.max(wall.z - wall.d * 0.5, Math.min(cz, wall.z + wall.d * 0.5));
    if ((cx - wx) ** 2 + (cz - wz) ** 2 <= radius ** 2) {
      wall.hp -= cfg.damage * ctx.damageMult;
      if (wall.hp <= 0) {
        wall.hp = 0;
        wall.destroyed = true;
      }
    }
  }

  for (const target of ctx.players.values()) {
    if (!target.alive || target.isSpectator) continue;
    const tr = ctx.configs.characters[target.character].radius;
    const dx = target.x - cx;
    const dz = target.z - cz;
    const dist = Math.hypot(dx, dz);
    if (dist > radius + tr) continue;

    const isAlly =
      owner && (target.id === owner.id || (owner.team !== 'FFA' && target.team === owner.team));

    if (isAlly) {
      if (cfg.heal > 0) {
        ctx.applyHeal(owner, target, cfg.heal);
      }
    } else if (cfg.damage > 0) {
      if (cfg.status?.kind === 'knockback' && !hasStatus(target, 'unstoppable') && !hasStatus(target, 'invuln')) {
        const kb = cfg.status.value ?? 4.0;
        const d = Math.max(0.1, dist);
        target.x += (dx / d) * kb * 0.6;
        target.z += (dz / d) * kb * 0.6;
        ctx.resolveWalls(target, tr);
      }
      ctx.applyDamage(owner, target, cfg.damage * ctx.damageMult, slot, cfg.id, cfg.status);
    }
  }
}
