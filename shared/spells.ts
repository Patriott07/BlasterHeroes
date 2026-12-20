import type { BattleSpellId } from './types.ts';

export interface BattleSpellMeta {
  id: BattleSpellId;
  name: string;
  shortLabel: string;
  description: string;
  cooldownSec: number;
  range: number;
  durationSec: number;
  color: string;
  tag: string;
}

export const BATTLE_SPELL_ORDER: BattleSpellId[] = [
  'flicker',
  'sprint',
  'execute',
  'revitalize',
  'aegis',
  'vengeance',
];

export const BATTLE_SPELLS: Record<BattleSpellId, BattleSpellMeta> = {
  flicker: {
    id: 'flicker',
    name: 'Flicker',
    shortLabel: 'Flicker',
    description: 'Teleport instan 4.8 unit ke arah bidik, menembus tembok dan peluru.',
    cooldownSec: 32,
    range: 4.8,
    durationSec: 0,
    color: '#fbbf24',
    tag: 'Mobilitas',
  },
  sprint: {
    id: 'sprint',
    name: 'Sprint',
    shortLabel: 'Sprint',
    description: 'Kecepatan gerak +55% dan kebal slow selama 4.5 detik.',
    cooldownSec: 28,
    range: 0,
    durationSec: 4.5,
    color: '#38bdf8',
    tag: 'Kecepatan',
  },
  execute: {
    id: 'execute',
    name: 'Execute',
    shortLabel: 'Execute',
    description: 'Tebas true damage ke musuh terdekat (4.5 unit); makin besar saat HP musuh rendah.',
    cooldownSec: 36,
    range: 4.5,
    durationSec: 0,
    color: '#f43f5e',
    tag: 'Finisher',
  },
  revitalize: {
    id: 'revitalize',
    name: 'Revitalize',
    shortLabel: 'Revitalize',
    description: 'Pulihkan 32 HP instan + ciptakan zona heal 9 HP/tick selama 3.5 detik.',
    cooldownSec: 40,
    range: 3.0,
    durationSec: 3.5,
    color: '#22c55e',
    tag: 'Sustain',
  },
  aegis: {
    id: 'aegis',
    name: 'Aegis',
    shortLabel: 'Aegis',
    description: 'Perisai pelindung 3.2 detik yang memblokir proyektil arah depan & bonus speed +15%.',
    cooldownSec: 38,
    range: 1.2,
    durationSec: 3.2,
    color: '#93c5fd',
    tag: 'Pertahanan',
  },
  vengeance: {
    id: 'vengeance',
    name: 'Vengeance',
    shortLabel: 'Vengeance',
    description: 'Pantulkan 45% damage yang diterima & tambah fire rate selama 3.5 detik.',
    cooldownSec: 36,
    range: 0,
    durationSec: 3.5,
    color: '#c084fc',
    tag: 'Counter',
  },
};

export function getBattleSpellMeta(id: BattleSpellId | undefined | null): BattleSpellMeta {
  if (id && id in BATTLE_SPELLS) return BATTLE_SPELLS[id];
  return BATTLE_SPELLS.flicker;
}
