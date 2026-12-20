import { useEffect, useState } from 'react';
import {
  Bomb,
  Crosshair,
  Flame,
  HeartHandshake,
  Radar,
  Shield,
  Zap,
} from 'lucide-react';
import { HERO_ROLE_META, HERO_ROLE_ORDER, getRoleMeta } from '../../shared/roles';
import type { CharacterConfig, CharacterId, HeroRole } from '../../shared/types';

interface HeroPickerProps {
  characters: Record<CharacterId, CharacterConfig>;
  selectedChar: CharacterId;
  onSelectChar: (char: CharacterId) => void;
  compact?: boolean;
}

const ROLE_ICONS: Record<HeroRole, typeof Shield> = {
  damage_dealer: Flame,
  tank: Shield,
  assassin: Zap,
  marksman: Crosshair,
  artillery: Bomb,
  controller: Radar,
  support: HeartHandshake,
};

export function HeroPicker({ characters, selectedChar, onSelectChar, compact = false }: HeroPickerProps) {
  const [activeRole, setActiveRole] = useState<'all' | HeroRole>('all');

  useEffect(() => {
    // Keep selection visible if user explicitly changed hero externally
  }, [selectedChar]);

  const allHeroes = Object.values(characters);
  const heroesToShow =
    activeRole === 'all' ? allHeroes : allHeroes.filter((c) => c.role === activeRole);
  const selectedHero = characters[selectedChar] ?? allHeroes[0];
  const selectedRoleMeta = getRoleMeta(selectedHero?.role);
  const activeRoleMeta = activeRole !== 'all' ? HERO_ROLE_META[activeRole] : null;

  return (
    <div className="space-y-3.5">
      {/* 7 Brawl Stars Role Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setActiveRole('all')}
          className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            activeRole === 'all'
              ? 'border-amber-400 bg-amber-500 text-zinc-950'
              : 'border-zinc-800 bg-zinc-900/80 text-zinc-400 hover:border-zinc-600 hover:text-zinc-100'
          }`}
        >
          All ({allHeroes.length})
        </button>
        {HERO_ROLE_ORDER.map((roleId) => {
          const meta = HERO_ROLE_META[roleId];
          const Icon = ROLE_ICONS[roleId];
          const count = allHeroes.filter((h) => h.role === roleId).length;
          const active = activeRole === roleId;
          return (
            <button
              type="button"
              key={roleId}
              onClick={() => setActiveRole(roleId)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? `${meta.borderClass} ${meta.bgClass} ${meta.textClass}`
                  : 'border-zinc-800 bg-zinc-900/80 text-zinc-400 hover:border-zinc-600 hover:text-zinc-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" style={{ color: active ? meta.color : undefined }} />
              {meta.shortLabel}
              <span className="font-mono-tabular opacity-65">{count}</span>
            </button>
          );
        })}
      </div>

      {activeRoleMeta && !compact && (
        <div className={`rounded-lg border px-3.5 py-2 text-xs ${activeRoleMeta.borderClass} ${activeRoleMeta.bgClass}`}>
          <span className={`font-semibold ${activeRoleMeta.textClass}`}>{activeRoleMeta.label}: </span>
          <span className="text-zinc-200">{activeRoleMeta.description}</span>
          <span className="ml-2 text-zinc-400">({activeRoleMeta.weakness})</span>
        </div>
      )}

      {/* Hero Cards Grid */}
      <div
        className={`grid gap-2 ${
          compact
            ? 'grid-cols-3 sm:grid-cols-5 lg:grid-cols-5'
            : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-5'
        }`}
      >
        {heroesToShow.map((h) => {
          const active = h.id === selectedChar;
          const rMeta = getRoleMeta(h.role);
          return (
            <button
              type="button"
              key={h.id}
              onClick={() => onSelectChar(h.id)}
              className={`group flex flex-col justify-between rounded-xl border p-2.5 text-left transition-all duration-150 ${
                active
                  ? 'border-amber-400 bg-zinc-900 ring-1 ring-amber-400/50'
                  : 'border-zinc-800 bg-zinc-950/75 hover:-translate-y-0.5 hover:border-zinc-600'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-1.5">
                  <div
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-display text-xs font-extrabold text-zinc-950 shadow-sm"
                    style={{ backgroundColor: h.color }}
                  >
                    {h.name.slice(0, 2).toUpperCase()}
                  </div>
                  <span
                    className="truncate text-[10px] font-semibold"
                    style={{ color: rMeta.color }}
                  >
                    {rMeta.shortLabel}
                  </span>
                </div>
                <div className="mt-2 font-display text-sm font-bold text-zinc-100 leading-tight">
                  {h.name}
                </div>
                <div className="truncate text-[11px] text-zinc-400">{h.title}</div>
              </div>
              {!compact && (
                <div className="mt-2 flex items-center justify-between border-t border-zinc-800/80 pt-1.5 font-mono-tabular text-[10px] text-zinc-400">
                  <span>HP {h.maxHp}</span>
                  <span>SPD {h.moveSpeed}</span>
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Selected Hero Summary */}
      {selectedHero && !compact && (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-zinc-800 pb-3">
            <div>
              <span className="font-display text-lg font-bold text-zinc-100">
                {selectedHero.name}
              </span>
              <span className="ml-2 text-xs text-zinc-400">
                {selectedHero.title} ·{' '}
                <span className="font-semibold" style={{ color: selectedRoleMeta.color }}>
                  {selectedRoleMeta.label}
                </span>
              </span>
            </div>
            <div className="font-mono-tabular text-xs text-zinc-400">
              HP {selectedHero.maxHp} · Spd {selectedHero.moveSpeed} · Ammo {selectedHero.maxAmmo} · Ult {selectedHero.ultCost} dmg
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/65 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-200">Attack · {selectedHero.attack.name}</span>
                <span className="font-mono-tabular text-zinc-400">{selectedHero.attack.damage} dmg</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                {selectedHero.attack.description}
              </p>
            </div>
            <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/65 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-amber-300">Skill · {selectedHero.skill.name}</span>
                <span className="font-mono-tabular text-zinc-400">CD {selectedHero.skill.cooldown}s</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                {selectedHero.skill.description}
              </p>
            </div>
            <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/65 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-cyan-300">Ult · {selectedHero.ultimate.name}</span>
                <span className="font-mono-tabular text-zinc-400">{selectedHero.ultimate.ult_cost} dmg</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                {selectedHero.ultimate.description}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
