import type { HeroRole } from './types';

export interface RoleMeta {
  id: HeroRole;
  label: string;
  shortLabel: string;
  color: string;
  bgClass: string;
  borderClass: string;
  textClass: string;
  description: string;
  strengths: string;
  weakness: string;
  examples: string;
}

export const HERO_ROLE_ORDER: HeroRole[] = [
  'damage_dealer',
  'tank',
  'assassin',
  'marksman',
  'artillery',
  'controller',
  'support',
];

export const HERO_ROLE_META: Record<HeroRole, RoleMeta> = {
  damage_dealer: {
    id: 'damage_dealer',
    label: 'Damage Dealer',
    shortLabel: 'Damage',
    color: '#f97316',
    bgClass: 'bg-orange-500/15',
    borderClass: 'border-orange-500/50',
    textClass: 'text-orange-300',
    description: 'Fokus burst/DPS tinggi untuk mencicil HP tebal, membongkar pertahanan, atau menghancurkan objektif.',
    strengths: 'DPS konsisten & burst serba bisa',
    weakness: 'HP menengah & butuh posisi aman',
    examples: 'Shelly, Surge, Chester, Colette',
  },
  tank: {
    id: 'tank',
    label: 'Tank',
    shortLabel: 'Tank',
    color: '#3b82f6',
    bgClass: 'bg-blue-500/15',
    borderClass: 'border-blue-500/50',
    textClass: 'text-blue-300',
    description: 'HP besar dan kuat buka jalan atau menekan area depan objektif.',
    strengths: 'Durabilitas tinggi & zona depan kuat',
    weakness: 'Rawan di-kite atau di-burst jarak jauh',
    examples: 'El Primo, Bull, Bibi, Frank',
  },
  assassin: {
    id: 'assassin',
    label: 'Assassin',
    shortLabel: 'Assassin',
    color: '#ec4899',
    bgClass: 'bg-pink-500/15',
    borderClass: 'border-pink-500/50',
    textClass: 'text-pink-300',
    description: 'Mobilitas tinggi untuk menutup jarak cepat dan menghabisi target empuk.',
    strengths: 'Burst eksekusi & blink/dash cepat',
    weakness: 'HP rendah, salah masuk mudah tumbang',
    examples: 'Mortis, Edgar, Lily, Stu',
  },
  marksman: {
    id: 'marksman',
    label: 'Marksman',
    shortLabel: 'Marksman',
    color: '#06b6d4',
    bgClass: 'bg-cyan-500/15',
    borderClass: 'border-cyan-500/50',
    textClass: 'text-cyan-300',
    description: 'Jangkauan jauh dan presisi tinggi untuk mengontrol lane dari jarak aman.',
    strengths: 'Range jauh & damage tunggal besar',
    weakness: 'Lemah jika musuh masuk jarak dekat',
    examples: 'Piper, Bea, Mandy, Angelo',
  },
  artillery: {
    id: 'artillery',
    label: 'Artillery',
    shortLabel: 'Artillery',
    color: '#a855f7',
    bgClass: 'bg-purple-500/15',
    borderClass: 'border-purple-500/50',
    textClass: 'text-purple-300',
    description: 'Menyerang melewati tembok/cover untuk mengusir musuh yang berlindung.',
    strengths: 'Tembus cover & tekanan area',
    weakness: 'Rentan saat ditekan Assassin',
    examples: 'Dynamike, Tick, Grom, Larry & Lawrie',
  },
  controller: {
    id: 'controller',
    label: 'Controller',
    shortLabel: 'Controller',
    color: '#14b8a6',
    bgClass: 'bg-teal-500/15',
    borderClass: 'border-teal-500/50',
    textClass: 'text-teal-300',
    description: 'Mengatur tempo lewat slow, knockback, jebakan, atau deny area agar objektif tetap aman.',
    strengths: 'Kontrol ruang & ganggu formasi',
    weakness: 'Burst tunggal sedang',
    examples: 'Gale, Otis, Emz, Bo',
  },
  support: {
    id: 'support',
    label: 'Support',
    shortLabel: 'Support',
    color: '#22c55e',
    bgClass: 'bg-emerald-500/15',
    borderClass: 'border-emerald-500/50',
    textClass: 'text-emerald-300',
    description: 'Heal, shield, buff kecepatan, atau utility untuk menjaga sustain tim.',
    strengths: 'Sustain tim & pembalik teamfight',
    weakness: 'Bergantung koordinasi dengan tim',
    examples: 'Byron, Pam, Berry, Poco',
  },
};

export function getRoleMeta(role: HeroRole | string | undefined): RoleMeta {
  if (role && role in HERO_ROLE_META) {
    return HERO_ROLE_META[role as HeroRole];
  }
  return HERO_ROLE_META.damage_dealer;
}
