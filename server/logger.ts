import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { CharacterId, ModeId } from '../shared/types.ts';

const LOGS_DIR = path.resolve(process.cwd(), 'logs');
const SESSION_ID = `sess_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}_${crypto.randomBytes(2).toString('hex')}`;

const MATCHES_HEADER =
  'session_id,config_version,timestamp,match_id,mode,map,duration_sec,winner_team,end_reason,team_a_comp,team_b_comp\n';
const PLAYER_ROUNDS_HEADER =
  'session_id,config_version,timestamp,match_id,player_id,player_name,is_bot,team,character,kills,deaths,damage_dealt,damage_taken,shots_fired,shots_hit,accuracy,skill_uses,skill_hits,ult_uses,ult_hits,ult_damage,time_to_first_ult_sec,time_alive_sec,won\n';
const EVENTS_HEADER =
  'session_id,config_version,timestamp,match_id,t_sec,event_type,ability_id,actor_id,target_id,value,pos_x,pos_z\n';

export interface MatchLogEntry {
  configVersion: string;
  matchId: string;
  mode: ModeId;
  mapId: string;
  durationSec: number;
  winnerTeam: string;
  endReason: string;
  teamAComp: string;
  teamBComp: string;
}

export interface PlayerRoundLogEntry {
  configVersion: string;
  matchId: string;
  playerId: string;
  playerName: string;
  isBot: boolean;
  team: string;
  character: CharacterId;
  kills: number;
  deaths: number;
  damageDealt: number;
  damageTaken: number;
  shotsFired: number;
  shotsHit: number;
  skillUses: number;
  skillHits: number;
  ultUses: number;
  ultHits: number;
  ultDamage: number;
  timeToFirstUltSec: number | null;
  timeAliveSec: number;
  won: boolean;
}

export interface EventLogEntry {
  configVersion: string;
  matchId: string;
  tSec: number;
  eventType: 'hit' | 'kill' | 'skill' | 'ult' | 'respawn' | 'objective_tick' | 'modifier';
  abilityId: string;
  actorId: string;
  targetId: string;
  value: string | number;
  posX: number;
  posZ: number;
}

function csvEscape(val: string | number | boolean): string {
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function ensureHeader(filePath: string, expectedHeader: string): void {
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, expectedHeader, 'utf-8');
    return;
  }
  const firstLine = fs.readFileSync(filePath, 'utf-8').split(/\r?\n/)[0] ?? '';
  if (`${firstLine}\n` !== expectedHeader) {
    fs.writeFileSync(filePath, expectedHeader, 'utf-8');
  }
}

export function ensureLogFiles(): void {
  if (!fs.existsSync(LOGS_DIR)) {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
  }
  ensureHeader(path.join(LOGS_DIR, 'matches.csv'), MATCHES_HEADER);
  ensureHeader(path.join(LOGS_DIR, 'player_rounds.csv'), PLAYER_ROUNDS_HEADER);
  ensureHeader(path.join(LOGS_DIR, 'events.csv'), EVENTS_HEADER);
}

export function logMatch(entry: MatchLogEntry): void {
  ensureLogFiles();
  const row = [
    SESSION_ID,
    entry.configVersion,
    new Date().toISOString(),
    entry.matchId,
    entry.mode,
    entry.mapId,
    entry.durationSec.toFixed(2),
    entry.winnerTeam,
    entry.endReason,
    entry.teamAComp,
    entry.teamBComp,
  ]
    .map(csvEscape)
    .join(',');
  fs.appendFileSync(path.join(LOGS_DIR, 'matches.csv'), row + '\n', 'utf-8');
}

export function logPlayerRound(entry: PlayerRoundLogEntry): void {
  ensureLogFiles();
  const accuracy = entry.shotsFired > 0 ? (entry.shotsHit / entry.shotsFired).toFixed(3) : '0.000';
  const tFirstUlt = entry.timeToFirstUltSec !== null ? entry.timeToFirstUltSec.toFixed(2) : '';
  const row = [
    SESSION_ID,
    entry.configVersion,
    new Date().toISOString(),
    entry.matchId,
    entry.playerId,
    entry.playerName,
    entry.isBot ? '1' : '0',
    entry.team,
    entry.character,
    entry.kills,
    entry.deaths,
    Math.round(entry.damageDealt),
    Math.round(entry.damageTaken),
    entry.shotsFired,
    entry.shotsHit,
    accuracy,
    entry.skillUses,
    entry.skillHits,
    entry.ultUses,
    entry.ultHits,
    Math.round(entry.ultDamage),
    tFirstUlt,
    entry.timeAliveSec.toFixed(2),
    entry.won ? '1' : '0',
  ]
    .map(csvEscape)
    .join(',');
  fs.appendFileSync(path.join(LOGS_DIR, 'player_rounds.csv'), row + '\n', 'utf-8');
}

export function logEventsBatch(entries: EventLogEntry[]): void {
  if (entries.length === 0) return;
  ensureLogFiles();
  const ts = new Date().toISOString();
  const lines = entries
    .map((e) =>
      [
        SESSION_ID,
        e.configVersion,
        ts,
        e.matchId,
        e.tSec.toFixed(2),
        e.eventType,
        e.abilityId,
        e.actorId,
        e.targetId,
        e.value,
        e.posX.toFixed(2),
        e.posZ.toFixed(2),
      ]
        .map(csvEscape)
        .join(','),
    )
    .join('\n');
  fs.appendFileSync(path.join(LOGS_DIR, 'events.csv'), lines + '\n', 'utf-8');
}

export function readCsvContent(filename: string): string | null {
  ensureLogFiles();
  const allowed = new Set(['matches.csv', 'player_rounds.csv', 'events.csv']);
  if (!allowed.has(filename)) return null;
  const fullPath = path.join(LOGS_DIR, filename);
  if (!fs.existsSync(fullPath)) return null;
  return fs.readFileSync(fullPath, 'utf-8');
}

export function clearLogFiles(): void {
  if (!fs.existsSync(LOGS_DIR)) {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
  }
  fs.writeFileSync(path.join(LOGS_DIR, 'matches.csv'), MATCHES_HEADER, 'utf-8');
  fs.writeFileSync(path.join(LOGS_DIR, 'player_rounds.csv'), PLAYER_ROUNDS_HEADER, 'utf-8');
  fs.writeFileSync(path.join(LOGS_DIR, 'events.csv'), EVENTS_HEADER, 'utf-8');
}

function parseCsvRows(content: string): Array<Record<string, string>> {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',');
  const rows: Array<Record<string, string>> = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    const cols: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      if (ch === '"' && line[c + 1] === '"') {
        current += '"';
        c++;
      } else if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        cols.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    cols.push(current);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? '';
    });
    rows.push(obj);
  }
  return rows;
}

export interface CharacterTelemetryStats {
  character: CharacterId;
  picks: number;
  pickRate: number;
  wins: number;
  winRate: number;
  avgKills: number;
  avgDamagePerSecAlive: number;
  avgAccuracy: number;
  avgSkillUses: number;
  avgUltUses: number;
  avgUltDamage: number;
}

export interface TelemetrySummary {
  sessionId: string;
  totalMatches: number;
  totalPlayerRounds: number;
  avgDurationSec: number;
  characterStats: CharacterTelemetryStats[];
  recentMatches: Array<Record<string, string>>;
  killPoints: Array<{ x: number; z: number; actor: string; matchId: string }>;
}

const ALL_HERO_IDS: CharacterId[] = [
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
];

export function getTelemetrySummary(): TelemetrySummary {
  ensureLogFiles();
  const matchRows = parseCsvRows(readCsvContent('matches.csv') ?? '');
  const playerRows = parseCsvRows(readCsvContent('player_rounds.csv') ?? '');
  const eventRows = parseCsvRows(readCsvContent('events.csv') ?? '');

  const totalMatches = matchRows.length;
  const totalPlayerRounds = playerRows.length;
  const avgDurationSec =
    totalMatches > 0
      ? matchRows.reduce((sum, r) => sum + (parseFloat(r.duration_sec) || 0), 0) / totalMatches
      : 0;

  const characterStats: CharacterTelemetryStats[] = ALL_HERO_IDS.map((ch) => {
    const rows = playerRows.filter((r) => r.character === ch);
    const picks = rows.length;
    const wins = rows.filter((r) => r.won === '1').length;
    const totalKills = rows.reduce((s, r) => s + (parseFloat(r.kills) || 0), 0);
    const totalDmg = rows.reduce((s, r) => s + (parseFloat(r.damage_dealt) || 0), 0);
    const totalAlive = rows.reduce((s, r) => s + (parseFloat(r.time_alive_sec) || 0), 0);
    const totalAcc = rows.reduce((s, r) => s + (parseFloat(r.accuracy) || 0), 0);
    const totalSkillUses = rows.reduce((s, r) => s + (parseFloat(r.skill_uses) || 0), 0);
    const totalUltUses = rows.reduce((s, r) => s + (parseFloat(r.ult_uses) || 0), 0);
    const totalUltDmg = rows.reduce((s, r) => s + (parseFloat(r.ult_damage) || 0), 0);
    return {
      character: ch,
      picks,
      pickRate: totalPlayerRounds > 0 ? picks / totalPlayerRounds : 0,
      wins,
      winRate: picks > 0 ? wins / picks : 0,
      avgKills: picks > 0 ? totalKills / picks : 0,
      avgDamagePerSecAlive: totalAlive > 0 ? totalDmg / totalAlive : 0,
      avgAccuracy: picks > 0 ? totalAcc / picks : 0,
      avgSkillUses: picks > 0 ? totalSkillUses / picks : 0,
      avgUltUses: picks > 0 ? totalUltUses / picks : 0,
      avgUltDamage: picks > 0 ? totalUltDmg / picks : 0,
    };
  });

  const killPoints = eventRows
    .filter((e) => e.event_type === 'kill')
    .slice(-150)
    .map((e) => ({
      x: parseFloat(e.pos_x) || 0,
      z: parseFloat(e.pos_z) || 0,
      actor: e.actor_id,
      matchId: e.match_id,
    }));

  return {
    sessionId: SESSION_ID,
    totalMatches,
    totalPlayerRounds,
    avgDurationSec,
    characterStats,
    recentMatches: matchRows.slice(-15).reverse(),
    killPoints,
  };
}
