import { useState } from 'react';
import { Download, Play, Search } from 'lucide-react';
import { HERO_ROLE_META, HERO_ROLE_ORDER, getRoleMeta } from '../../shared/roles';
import type { AbilityConfig, CharacterConfig, GameConfigsPayload, HeroRole } from '../../shared/types';
import { SkillPreviewModal } from './SkillPreviewModal';

interface HeroesCatalogProps {
  configs: GameConfigsPayload;
}

export function HeroesCatalog({ configs }: HeroesCatalogProps) {
  const [roleFilter, setRoleFilter] = useState<'all' | HeroRole>('all');
  const [query, setQuery] = useState('');
  const [preview, setPreview] = useState<{
    hero: CharacterConfig;
    slot: 'attack' | 'skill' | 'ultimate';
    ability: AbilityConfig;
  } | null>(null);

  const heroes = Object.values(configs.characters).filter((h) => {
    if (roleFilter !== 'all' && h.role !== roleFilter) return false;
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      return (
        h.name.toLowerCase().includes(q) ||
        h.title.toLowerCase().includes(q) ||
        h.attack.name.toLowerCase().includes(q) ||
        h.skill.name.toLowerCase().includes(q) ||
        h.ultimate.name.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const renderAbilityRow = (
    hero: CharacterConfig,
    slot: 'attack' | 'skill' | 'ultimate',
    ab: AbilityConfig,
  ) => {
    const slotLabel =
      slot === 'attack' ? 'Attack (LMB)' : slot === 'skill' ? 'Skill (Q / RMB)' : 'Ultimate (Space)';
    const slotColor =
      slot === 'attack' ? 'text-amber-300' : slot === 'skill' ? 'text-sky-300' : 'text-cyan-300';

    return (
      <div key={slot} className="rounded-lg border border-zinc-800 bg-zinc-950/75 p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className={`text-[10px] font-bold uppercase tracking-wider ${slotColor}`}>{slotLabel}</div>
            <div className="mt-0.5 text-sm font-semibold text-zinc-100">
              {ab.name}{' '}
              <span className="font-mono-tabular text-[11px] font-normal text-zinc-500">
                [{ab.type}{ab.pattern ? ` · ${ab.pattern}` : ''}]
              </span>
            </div>
          </div>
          <button
            onClick={() => setPreview({ hero, slot, ability: ab })}
            className="inline-flex items-center gap-1 rounded-md border border-amber-500/50 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-300 transition-colors hover:bg-amber-500/20 whitespace-nowrap"
          >
            <Play className="h-3 w-3" />
            Preview
          </button>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">{ab.description}</p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono-tabular text-[11px] text-zinc-300">
          <span>Dmg: <b className="text-amber-300">{ab.damage}</b>{ab.count && ab.count > 1 ? ` x${ab.count}` : ''}</span>
          {ab.heal > 0 && <span>Heal: <b className="text-emerald-400">{ab.heal}</b></span>}
          <span>Range: {ab.range}</span>
          {ab.radius > 0 && <span>Radius: {ab.radius}</span>}
          {ab.cooldown > 0 && <span>CD: {ab.cooldown}s</span>}
          {ab.ult_cost > 0 && <span>Ult Cost: <b className="text-cyan-300">{ab.ult_cost}</b></span>}
          {ab.duration > 0 && <span>Dur: {ab.duration}s</span>}
          {ab.cast_time > 0 && <span>Cast: {ab.cast_time}s</span>}
          {ab.pierce_walls && <span className="text-violet-300">Pierce Walls</span>}
          {ab.status && ab.status.kind !== 'none' && (
            <span className="text-rose-300">
              {ab.status.kind.toUpperCase()} ({ab.status.duration}s)
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-800 pb-6">
        <div>
          <div className="text-xs font-mono-tabular text-zinc-400">
            Live from /config/characters.json · Config {configs.configVersion}
          </div>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-zinc-100">
            Heroes & Skills Encyclopedia
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-zinc-400">
            Inspect every hero's base stats, damage scaling, cooldowns, and click Preview to watch an animated simulation of any ability.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/docs/HERO_SKILLS_AND_DAMAGE.md?download=1"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Skills MD
          </a>
          <a
            href="/api/docs/GDD_Chaos_Blast.md?download=1"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            GDD MD
          </a>
        </div>
      </div>

      {/* 7 Brawl Stars Role Filters */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setRoleFilter('all')}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              roleFilter === 'all'
                ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            All ({Object.keys(configs.characters).length})
          </button>
          {HERO_ROLE_ORDER.map((r) => {
            const meta = HERO_ROLE_META[r];
            const count = Object.values(configs.characters).filter((c) => c.role === r).length;
            const active = roleFilter === r;
            return (
              <button
                key={r}
                onClick={() => setRoleFilter(r)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? `${meta.borderClass} ${meta.bgClass} ${meta.textClass}`
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {meta.label} ({count})
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-zinc-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search hero or skill..."
            className="w-full rounded-lg border border-zinc-800 bg-zinc-900 py-2 pr-3 pl-9 text-xs text-zinc-100 outline-none focus:border-amber-500"
          />
        </div>
      </div>

      {/* Selected Role Description */}
      {roleFilter !== 'all' && (
        <div
          className={`mt-4 rounded-xl border p-4 text-xs ${HERO_ROLE_META[roleFilter].borderClass} ${HERO_ROLE_META[roleFilter].bgClass}`}
        >
          <div className={`font-display text-sm font-bold ${HERO_ROLE_META[roleFilter].textClass}`}>
            {HERO_ROLE_META[roleFilter].label}
          </div>
          <p className="mt-1 text-zinc-200">{HERO_ROLE_META[roleFilter].description}</p>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-zinc-300">
            <span>Kuat: <b>{HERO_ROLE_META[roleFilter].strengths}</b></span>
            <span>Lemah: <b>{HERO_ROLE_META[roleFilter].weakness}</b></span>
            <span className="text-zinc-400">Inspirasi: {HERO_ROLE_META[roleFilter].examples}</span>
          </div>
        </div>
      )}

      {/* Hero Cards Grid */}
      <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-2">
        {heroes.map((h) => {
          const rMeta = getRoleMeta(h.role);
          return (
          <div key={h.id} className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/15 font-display text-base font-extrabold text-zinc-950"
                  style={{ backgroundColor: h.color }}
                >
                  {h.name.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-lg font-bold text-zinc-100">{h.name}</h2>
                    <span className={`text-xs font-semibold ${rMeta.textClass}`}>
                      · {rMeta.label}
                    </span>
                  </div>
                  <div className="text-xs text-zinc-400">{h.title}</div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-right font-mono-tabular text-[11px]">
                <div>
                  <div className="text-zinc-500">HP</div>
                  <div className="font-bold text-emerald-400">{h.maxHp}</div>
                </div>
                <div>
                  <div className="text-zinc-500">SPD</div>
                  <div className="font-bold text-zinc-200">{h.moveSpeed}</div>
                </div>
                <div>
                  <div className="text-zinc-500">AMMO</div>
                  <div className="font-bold text-amber-300">{h.maxAmmo}</div>
                </div>
              </div>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-zinc-400">{h.summary}</p>

            <div className="mt-4 space-y-2.5">
              {renderAbilityRow(h, 'attack', h.attack)}
              {renderAbilityRow(h, 'skill', h.skill)}
              {renderAbilityRow(h, 'ultimate', h.ultimate)}
            </div>
          </div>
          );
        })}
      </div>

      {preview && (
        <SkillPreviewModal
          hero={preview.hero}
          slot={preview.slot}
          ability={preview.ability}
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  );
}
