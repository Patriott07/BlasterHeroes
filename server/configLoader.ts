import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  CharacterConfig,
  CharacterId,
  GameConfigsPayload,
  MapConfig,
  ModeConfig,
  ModeId,
} from '../shared/types.ts';

const CONFIG_DIR = path.resolve(process.cwd(), 'config');
const MAPS_DIR = path.join(CONFIG_DIR, 'maps');

let cachedConfigs: GameConfigsPayload | null = null;
let defaultCharactersRaw: string | null = null;
let defaultModesRaw: string | null = null;

function computeVersionHash(
  characters: Record<CharacterId, CharacterConfig>,
  modes: Record<ModeId, ModeConfig>,
  maps: Record<string, MapConfig>,
): string {
  const hash = crypto.createHash('sha256');
  hash.update(JSON.stringify(characters));
  hash.update(JSON.stringify(modes));
  hash.update(JSON.stringify(maps));
  return hash.digest('hex').slice(0, 8);
}

export function loadConfigs(forceReload = false): GameConfigsPayload {
  if (cachedConfigs && !forceReload) {
    return cachedConfigs;
  }

  const charPath = path.join(CONFIG_DIR, 'characters.json');
  const modesPath = path.join(CONFIG_DIR, 'modes.json');

  const charRaw = fs.readFileSync(charPath, 'utf-8');
  const modesRaw = fs.readFileSync(modesPath, 'utf-8');

  if (!defaultCharactersRaw) defaultCharactersRaw = charRaw;
  if (!defaultModesRaw) defaultModesRaw = modesRaw;

  const characters = JSON.parse(charRaw) as Record<CharacterId, CharacterConfig>;
  const modes = JSON.parse(modesRaw) as Record<ModeId, ModeConfig>;

  const maps: Record<string, MapConfig> = {};
  if (fs.existsSync(MAPS_DIR)) {
    const files = fs.readdirSync(MAPS_DIR).filter((f) => f.endsWith('.json')).sort();
    for (const file of files) {
      const mapData = JSON.parse(fs.readFileSync(path.join(MAPS_DIR, file), 'utf-8')) as MapConfig;
      maps[mapData.id] = mapData;
    }
  }

  const configVersion = computeVersionHash(characters, modes, maps);
  cachedConfigs = {
    configVersion,
    characters,
    modes,
    maps,
  };
  return cachedConfigs;
}

export function saveCharactersConfig(characters: Record<CharacterId, CharacterConfig>): GameConfigsPayload {
  if (!characters || typeof characters !== 'object' || Object.keys(characters).length === 0) {
    throw new Error('Characters config tidak boleh kosong.');
  }
  const charPath = path.join(CONFIG_DIR, 'characters.json');
  fs.writeFileSync(charPath, JSON.stringify(characters, null, 2) + '\n', 'utf-8');
  return loadConfigs(true);
}

export function saveModesConfig(modes: Record<ModeId, ModeConfig>): GameConfigsPayload {
  if (!modes || typeof modes !== 'object' || Object.keys(modes).length === 0) {
    throw new Error('Modes config tidak boleh kosong.');
  }
  const modesPath = path.join(CONFIG_DIR, 'modes.json');
  fs.writeFileSync(modesPath, JSON.stringify(modes, null, 2) + '\n', 'utf-8');
  return loadConfigs(true);
}

export function resetDefaultConfigs(): GameConfigsPayload {
  if (defaultCharactersRaw) {
    fs.writeFileSync(path.join(CONFIG_DIR, 'characters.json'), defaultCharactersRaw, 'utf-8');
  }
  if (defaultModesRaw) {
    fs.writeFileSync(path.join(CONFIG_DIR, 'modes.json'), defaultModesRaw, 'utf-8');
  }
  return loadConfigs(true);
}
