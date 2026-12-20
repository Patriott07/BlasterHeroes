import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Check, Clock, Flame, Shield, Sparkles, Swords, X, Zap } from 'lucide-react';
import { getRoleMeta } from '../../shared/roles';
import { BATTLE_SPELLS, BATTLE_SPELL_ORDER, getBattleSpellMeta } from '../../shared/spells';
import type {
  BattleSpellId,
  CharacterId,
  GameConfigsPayload,
  ModeId,
  RoomStateSnapshot,
} from '../../shared/types';
import { HeroModelPreview3D } from './HeroModelPreview3D';
import { HeroPicker } from './HeroPicker';

import arenaBg from '../assets/images/esports_arena_hall_1797727430005.jpg';
import vsBg from '../assets/images/versus_stage_backdrop_1797727429930.jpg';

const ARENA_BG = arenaBg;
const VS_BG = vsBg;

const LOADING_TIPS = [
  'Tip: Ultimate terisi dari TOTAL DAMAGE yang kamu berikan, bukan dari waktu tunggu.',
  'Tip: Artillery (Boomer, Fuse, Quake) mampu menyerang melewati tembok untuk mengusir musuh.',
  'Tip: Tekan F (atau tombol Spell di kanan bawah HP) untuk mengaktifkan Battle Spell.',
  'Tip: Assassin (Nyx, Viper, Ghost) sangat mematikan terhadap Marksman & Artillery.',
  'Tip: Tekan E atau 1–6 saat bertarung untuk emote cepat beserta suara announcer.',
];

interface MatchmakingScreenProps {
  configs: GameConfigsPayload;
  modeId: ModeId;
  mapId: string;
  selectedChar: CharacterId;
  onCancel: () => void;
  onMatched: () => void;
}

export function MatchmakingScreen({
  configs,
  modeId,
  mapId,
  selectedChar,
  onCancel,
  onMatched,
}: MatchmakingScreenProps) {
  const [elapsed, setElapsed] = useState(0);
  const [foundCount, setFoundCount] = useState(1);
  const modeCfg = configs.modes[modeId];
  const mapCfg = configs.maps[mapId];
  const targetSlots = modeId === 'duel' ? 2 : modeId === 'practice' ? 1 : 4;
  const matched = foundCount >= targetSlots;

  useEffect(() => {
    const start = performance.now();
    const timer = setInterval(() => {
      const sec = (performance.now() - start) / 1000;
      setElapsed(sec);
      if (modeId === 'practice') {
        setFoundCount(targetSlots);
      } else {
        setFoundCount(Math.min(targetSlots, 1 + Math.floor(sec / 0.45)));
      }
    }, 100);
    return () => clearInterval(timer);
  }, [modeId, targetSlots]);

  useEffect(() => {
    if (!matched) return;
    const t = setTimeout(onMatched, 520);
    return () => clearTimeout(t);
  }, [matched, onMatched]);

  const hero = configs.characters[selectedChar];
  const rMeta = getRoleMeta(hero?.role);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-zinc-950 px-6"
    >
      <img
        src={ARENA_BG}
        alt="Arena stadium"
        referrerPolicy="no-referrer"
        className="absolute inset-0 h-full w-full object-cover opacity-30"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-zinc-950/90 via-zinc-950/75 to-zinc-950" />

      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-lg rounded-2xl border border-zinc-800/90 bg-zinc-950/88 p-8 text-center shadow-2xl backdrop-blur-md"
      >
        <div className="text-xs font-mono-tabular text-zinc-400">
          {modeCfg?.name ?? modeId} · {mapCfg?.name ?? mapId}
        </div>

        {/* Concentric Radar Pulse */}
        <div className="relative mx-auto mt-6 flex h-32 w-32 items-center justify-center">
          <motion.div
            animate={{ scale: [1, 1.55], opacity: [0.55, 0] }}
            transition={{ duration: 1.5, repeat: Infinity, ease: 'easeOut' }}
            className={`absolute inset-0 rounded-full border-2 ${
              matched ? 'border-emerald-400' : 'border-amber-400'
            }`}
          />
          <motion.div
            animate={{ scale: [1, 1.35], opacity: [0.4, 0] }}
            transition={{ duration: 1.5, repeat: Infinity, ease: 'easeOut', delay: 0.45 }}
            className={`absolute inset-3 rounded-full border ${
              matched ? 'border-emerald-300' : 'border-amber-300'
            }`}
          />
          <div
            className={`flex h-20 w-20 items-center justify-center rounded-full border-2 shadow-xl transition-colors ${
              matched
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                : 'border-amber-400 bg-amber-500/15 text-amber-300'
            }`}
          >
            {matched ? <Check className="h-9 w-9" /> : <Swords className="h-8 w-8 animate-pulse" />}
          </div>
        </div>

        <h2 className="mt-6 font-display text-3xl font-bold tracking-tight text-zinc-100">
          {matched ? 'Match Found!' : 'Finding Match...'}
        </h2>

        <div className="mt-2 inline-flex items-center gap-2 font-mono-tabular text-sm text-zinc-400">
          <Clock className="h-4 w-4 text-amber-400" />
          <span>{elapsed.toFixed(1)}s</span>
          <span aria-hidden="true">·</span>
          <span className={matched ? 'text-emerald-400 font-semibold' : 'text-amber-300'}>
            {foundCount}/{targetSlots} Ready
          </span>
        </div>

        {/* Slot Dots */}
        <div className="mt-6 flex items-center justify-center gap-3">
          {Array.from({ length: targetSlots }).map((_, i) => {
            const ready = i < foundCount;
            return (
              <motion.div
                key={i}
                initial={{ scale: 0.8 }}
                animate={{ scale: ready ? 1.05 : 0.92 }}
                className={`flex h-11 w-11 items-center justify-center rounded-xl border text-xs font-bold transition-colors ${
                  ready
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-zinc-800 bg-zinc-900/70 text-zinc-600'
                }`}
              >
                {i === 0 ? 'YOU' : ready ? 'OK' : '···'}
              </motion.div>
            );
          })}
        </div>

        {hero && (
          <div className="mt-6 border-t border-zinc-800 pt-4 text-xs text-zinc-400">
            Preferred Hero: <span className="font-semibold text-zinc-100">{hero.name}</span>{' '}
            <span className={rMeta.textClass}>({rMeta.label})</span>
          </div>
        )}

        <button
          type="button"
          onClick={onCancel}
          className="mt-6 inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-5 py-2 text-xs font-semibold text-zinc-200 transition-colors hover:border-rose-500/60 hover:text-rose-200"
        >
          <X className="h-3.5 w-3.5" />
          Cancel Queue
        </button>
      </motion.div>
    </motion.div>
  );
}

interface HeroSelectScreenProps {
  configs: GameConfigsPayload;
  modeId: ModeId;
  mapId: string;
  selectedChar: CharacterId;
  onSelectChar: (char: CharacterId) => void;
  selectedSpell: BattleSpellId;
  onSelectSpell: (spell: BattleSpellId) => void;
  onLockIn: () => void;
  onBack: () => void;
}

export function HeroSelectScreen({
  configs,
  modeId,
  mapId,
  selectedChar,
  onSelectChar,
  selectedSpell,
  onSelectSpell,
  onLockIn,
  onBack,
}: HeroSelectScreenProps) {
  const [countdown, setCountdown] = useState(25);
  const hero = configs.characters[selectedChar];
  const rMeta = getRoleMeta(hero?.role);
  const spellMeta = BATTLE_SPELLS[selectedSpell];
  const modeCfg = configs.modes[modeId];
  const mapCfg = configs.maps[mapId];

  useEffect(() => {
    const t = setInterval(() => {
      setCountdown((c) => (c <= 1 ? 0 : c - 1));
    }, 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (countdown === 0) onLockIn();
  }, [countdown, onLockIn]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      className="relative flex min-h-screen w-full flex-col overflow-hidden bg-zinc-950"
    >
      <img
        src={ARENA_BG}
        alt="Hero Draft Arena"
        referrerPolicy="no-referrer"
        className="absolute inset-0 h-full w-full object-cover opacity-22"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-zinc-950/92 via-zinc-950/82 to-zinc-950" />

      <div className="relative z-10 mx-auto flex w-full max-w-[1200px] flex-1 flex-col px-5 py-6">
        {/* Draft Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800/80 pb-4">
          <div>
            <div className="text-xs font-mono-tabular text-zinc-400">
              Hero Selection · {modeCfg?.name} · {mapCfg?.name}
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-zinc-100">
              Choose Your Champion
            </h1>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 font-mono-tabular text-2xl font-bold text-amber-400">
              <Clock className="h-5 w-5" />
              <span>{countdown}s</span>
            </div>
            <button
              type="button"
              onClick={onBack}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
            >
              Back
            </button>
          </div>
        </div>

        {/* Split 3D Turntable Spotlight + 7-Class Hero Grid & Battle Spell Picker */}
        <div className="mt-5 grid flex-1 grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Spotlight Card with Live 3D Hero Preview */}
          <div className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-950/90 p-5 lg:col-span-5">
            {hero && (
              <>
                <div className="space-y-4">
                  <div className="relative overflow-hidden rounded-xl border border-zinc-800/90 bg-zinc-900/50">
                    <HeroModelPreview3D
                      characterId={hero.id}
                      charConfig={hero}
                      className="h-56 w-full"
                    />
                    <div className="pointer-events-none absolute top-3 left-3">
                      <div className={`text-[11px] font-bold uppercase tracking-wider ${rMeta.textClass}`}>
                        {rMeta.label}
                      </div>
                      <h2 className="font-display text-2xl font-bold leading-tight text-zinc-50">
                        {hero.name}
                      </h2>
                      <div className="text-xs text-zinc-400">{hero.title}</div>
                    </div>
                  </div>

                  <p className="text-xs leading-relaxed text-zinc-300">{hero.summary}</p>

                  <div className="grid grid-cols-4 gap-2 rounded-xl border border-zinc-800 bg-zinc-900/70 p-3 font-mono-tabular text-xs">
                    <div>
                      <div className="text-[10px] uppercase text-zinc-500">HP</div>
                      <div className="font-bold text-emerald-400">{hero.maxHp}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-zinc-500">SPD</div>
                      <div className="font-bold text-zinc-100">{hero.moveSpeed}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-zinc-500">AMMO</div>
                      <div className="font-bold text-amber-300">{hero.maxAmmo}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-zinc-500">ULT</div>
                      <div className="font-bold text-sky-300">{hero.ultCost}</div>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="rounded-lg border border-zinc-800 bg-zinc-900/55 px-3 py-2">
                      <div className="flex items-center justify-between font-semibold text-zinc-100">
                        <span className="inline-flex items-center gap-1.5">
                          <Swords className="h-3.5 w-3.5 text-amber-300" />
                          {hero.attack.name}
                        </span>
                        <span className="font-mono-tabular text-amber-300">
                          {hero.attack.damage}{hero.attack.count && hero.attack.count > 1 ? `×${hero.attack.count}` : ''} dmg
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-zinc-400 line-clamp-2">{hero.attack.description}</p>
                    </div>

                    <div className="rounded-lg border border-zinc-800 bg-zinc-900/55 px-3 py-2">
                      <div className="flex items-center justify-between font-semibold text-amber-300">
                        <span className="inline-flex items-center gap-1.5">
                          <Zap className="h-3.5 w-3.5" />
                          {hero.skill.name}
                        </span>
                        <span className="font-mono-tabular text-zinc-400">CD {hero.skill.cooldown}s</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-zinc-400 line-clamp-2">{hero.skill.description}</p>
                    </div>

                    <div className="rounded-lg border border-zinc-800 bg-zinc-900/55 px-3 py-2">
                      <div className="flex items-center justify-between font-semibold text-sky-300">
                        <span className="inline-flex items-center gap-1.5">
                          <Flame className="h-3.5 w-3.5" />
                          {hero.ultimate.name}
                        </span>
                        <span className="font-mono-tabular text-zinc-400">{hero.ultimate.ult_cost} dmg</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-zinc-400 line-clamp-2">{hero.ultimate.description}</p>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onLockIn}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-6 py-3.5 font-display text-base font-bold tracking-wide text-zinc-950 transition-colors hover:bg-amber-400 active:scale-[0.99]"
                >
                  <Shield className="h-5 w-5" />
                  LOCK IN · {hero.name.toUpperCase()} + {spellMeta.name.toUpperCase()}
                </button>
              </>
            )}
          </div>

          {/* Right Column: Hero Roster Grid + Battle Spell Picker */}
          <div className="flex flex-col gap-4 lg:col-span-7">
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/88 p-5">
              <HeroPicker
                characters={configs.characters}
                selectedChar={selectedChar}
                onSelectChar={onSelectChar}
                compact
              />
            </div>

            {/* Battle Spell Selector */}
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/88 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  Battle Spell (Tombol F)
                </div>
                <span className="font-mono-tabular text-[11px] text-zinc-400">
                  Dipilih: <b className="text-zinc-100">{spellMeta.name}</b> · CD {spellMeta.cooldownSec}s
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {BATTLE_SPELL_ORDER.map((spId) => {
                  const sp = BATTLE_SPELLS[spId];
                  const active = selectedSpell === spId;
                  return (
                    <button
                      key={spId}
                      type="button"
                      onClick={() => onSelectSpell(spId)}
                      className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                        active
                          ? 'border-amber-400 bg-amber-500/12'
                          : 'border-zinc-800 bg-zinc-900/65 hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="flex items-center gap-2 text-xs font-bold text-zinc-100">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-sm"
                            style={{ backgroundColor: sp.color }}
                          />
                          {sp.name}
                        </span>
                        <span className="font-mono-tabular text-[10px] text-zinc-400">
                          {sp.cooldownSec}s
                        </span>
                      </div>
                      <div className="mt-1 text-[10px] font-medium uppercase tracking-wide text-zinc-500">
                        {sp.tag}
                      </div>
                    </button>
                  );
                })}
              </div>

              <p className="mt-3 border-t border-zinc-800/80 pt-2.5 text-xs text-zinc-300">
                <b style={{ color: spellMeta.color }}>{spellMeta.name}:</b> {spellMeta.description}
              </p>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

interface LoadingVsScreenProps {
  configs: GameConfigsPayload;
  roomState: RoomStateSnapshot | null;
  fallbackModeId: ModeId;
  fallbackMapId: string;
  fallbackChar: CharacterId;
  fallbackPlayerName: string;
  onComplete: () => void;
}

export function LoadingVsScreen({
  configs,
  roomState,
  fallbackModeId,
  fallbackMapId,
  fallbackChar,
  fallbackPlayerName,
  onComplete,
}: LoadingVsScreenProps) {
  const [progress, setProgress] = useState(0);
  const [barDone, setBarDone] = useState(false);
  const [tip] = useState(() => LOADING_TIPS[Math.floor(Math.random() * LOADING_TIPS.length)]);

  useEffect(() => {
    const start = performance.now();
    const duration = 1200;
    const id = setInterval(() => {
      const pct = Math.min(100, Math.round(((performance.now() - start) / duration) * 100));
      setProgress(pct);
      if (pct >= 100) {
        clearInterval(id);
        setBarDone(true);
      }
    }, 32);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!barDone) return;
    if (roomState?.phase !== 'playing') return;
    const t = setTimeout(onComplete, 180);
    return () => clearTimeout(t);
  }, [barDone, roomState?.phase, onComplete]);

  const active = roomState
    ? roomState.players.filter((p) => !p.isSpectator && p.team !== 'SPEC')
    : [
        {
          id: 'local-preview',
          name: fallbackPlayerName || 'Player 1',
          character: fallbackChar,
          battleSpell: undefined as BattleSpellId | undefined,
          team: 'A' as const,
          isBot: false,
          isSpectator: false,
          ready: true,
        },
      ];
  const teamA = active.filter((p) => p.team === 'A');
  const teamB = active.filter((p) => p.team === 'B');
  const modeCfg = configs.modes[roomState?.mode ?? fallbackModeId];
  const mapCfg = configs.maps[roomState?.mapId ?? fallbackMapId];

  const renderRosterSide = (list: typeof teamA, alignRight: boolean) => (
    <div className={`space-y-3 ${alignRight ? 'text-right' : 'text-left'}`}>
      {list.map((p, idx) => {
        const hero = configs.characters[p.character];
        const rMeta = getRoleMeta(hero?.role);
        return (
          <motion.div
            key={p.id}
            initial={{ opacity: 0, x: alignRight ? 28 : -28 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.3, delay: idx * 0.06, ease: [0.16, 1, 0.3, 1] }}
            className={`flex items-center gap-3 rounded-xl border bg-zinc-950/78 px-4 py-2.5 backdrop-blur-sm ${
              alignRight
                ? 'flex-row-reverse border-rose-500/40'
                : 'border-sky-500/40'
            }`}
          >
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl font-display text-sm font-extrabold text-zinc-950 shadow-lg"
              style={{ backgroundColor: hero?.color ?? '#fbbf24' }}
            >
              {(hero?.name ?? p.character).slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="truncate font-display text-base font-bold text-zinc-100">
                {hero?.name ?? p.character}
              </div>
              <div className="truncate text-xs text-zinc-400">
                {p.name} · <span style={{ color: rMeta.color }}>{rMeta.label}</span>
                {p.battleSpell ? ` · ${getBattleSpellMeta(p.battleSpell).name}` : ''}
              </div>
            </div>
          </motion.div>
        );
      })}
    </div>
  );

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.28 }}
      className="relative flex min-h-screen w-full flex-col justify-between overflow-hidden bg-zinc-950 px-6 py-10"
    >
      <img
        src={VS_BG}
        alt="Versus Clash"
        referrerPolicy="no-referrer"
        className="absolute inset-0 h-full w-full object-cover opacity-55"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/35 to-zinc-950/85" />

      <div className="relative z-10 text-center">
        <div className="text-xs font-mono-tabular uppercase tracking-widest text-amber-300">
          {modeCfg?.name} · {mapCfg?.name}
        </div>
        <h2 className="mt-1 font-display text-3xl font-bold text-zinc-100">
          Preparing Battle Arena
        </h2>
      </div>

      <div className="relative z-10 mx-auto my-8 grid w-full max-w-4xl grid-cols-1 items-center gap-6 md:grid-cols-11">
        <div className="md:col-span-5">
          <div className="mb-2 text-xs font-bold uppercase tracking-wider text-sky-400">Team A</div>
          {renderRosterSide(teamA.length > 0 ? teamA : active.slice(0, 1), false)}
        </div>

        <motion.div
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="text-center font-display text-5xl font-extrabold tracking-widest text-amber-400 drop-shadow-[0_0_25px_rgba(245,158,11,0.5)] md:col-span-1"
        >
          VS
        </motion.div>

        <div className="md:col-span-5">
          <div className="mb-2 text-right text-xs font-bold uppercase tracking-wider text-rose-400">
            Team B
          </div>
          {renderRosterSide(teamB.length > 0 ? teamB : active.slice(1), true)}
        </div>
      </div>

      <div className="relative z-10 mx-auto w-full max-w-xl">
        <div className="flex items-center justify-between text-xs font-mono-tabular text-zinc-300">
          <span>Loading 3D Arena & Heroes</span>
          <span className="font-bold text-amber-300">{progress}%</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-900">
          <motion.div
            className="h-full bg-gradient-to-r from-sky-400 via-amber-400 to-rose-500"
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="mt-3 text-center text-xs text-zinc-400">{tip}</p>
      </div>
    </motion.div>
  );
}
