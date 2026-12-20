import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Code2,
  Download,
  Play,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { HERO_ROLE_META, HERO_ROLE_ORDER, getRoleMeta } from '../../shared/roles';
import type {
  AbilityComponentType,
  AbilityConfig,
  CharacterConfig,
  CharacterId,
  GameConfigsPayload,
  HeroRole,
  ModeConfig,
  ModeId,
  StatusEffectKind,
} from '../../shared/types';

interface BalanceEditorProps {
  configs: GameConfigsPayload;
  onConfigsUpdated: (next: GameConfigsPayload) => void;
  onQuickShow?: (heroId: CharacterId, rivalHeroId: CharacterId) => void;
}

type AbilitySlot = 'attack' | 'skill' | 'ultimate';

const ABILITY_TYPES: AbilityComponentType[] = [
  'projectile',
  'melee_arc',
  'dash',
  'area',
  'shield',
  'summon',
  'beam',
  'buff',
];

const PATTERN_OPTIONS = [
  '',
  'linear',
  'spread',
  'burst',
  'lob',
  'boomerang',
  'sticky',
  'charge',
  'carpet',
  'blink',
  'recoil_jump',
] as const;

const SUMMON_KIND_OPTIONS = ['', 'turret', 'mine', 'ice_wall', 'dome'] as const;

const STATUS_KINDS: StatusEffectKind[] = [
  'none',
  'slow',
  'stun',
  'knockback',
  'burn',
  'marked',
  'pull',
  'vortex',
  'invuln',
  'unstoppable',
  'thorn',
  'scope',
  'bullet_storm',
  'haste',
];

interface DiagnosticItem {
  level: 'danger' | 'warn' | 'ok';
  title: string;
  detail: string;
}

function computeHeroDiagnostics(ch: CharacterConfig): {
  burstPerShot: number;
  sustainedDps: number;
  ttkTank: number;
  ttkMarksman: number;
  items: DiagnosticItem[];
} {
  const count = Math.max(1, ch.attack.count ?? 1);
  const burstPerShot = Math.max(0, ch.attack.damage * count);
  const fireCd = Math.max(0.08, ch.fireCooldownSec || 0.35);
  const ammo = Math.max(1, ch.maxAmmo || 1);
  const reload = Math.max(0.1, ch.reloadSec || 1);
  const cycleTime = ammo * fireCd + reload;
  const sustainedDps = (ammo * burstPerShot) / cycleTime;
  const effectiveDps = Math.max(1, sustainedDps);
  const ttkTank = 140 / effectiveDps;
  const ttkMarksman = 75 / effectiveDps;

  const items: DiagnosticItem[] = [];

  if (ch.maxHp > 260) {
    items.push({
      level: 'danger',
      title: 'HP terlalu tinggi',
      detail: `${ch.maxHp} HP membuat hero sangat sulit dibunuh (standar Tank 120–210).`,
    });
  } else if (ch.maxHp < 45) {
    items.push({
      level: 'danger',
      title: 'HP terlalu rendah',
      detail: `${ch.maxHp} HP berisiko langsung tumbang dalam 1–2 tembakan.`,
    });
  }

  if (ch.moveSpeed > 7.5) {
    items.push({
      level: 'danger',
      title: 'Kecepatan gerak ekstrem',
      detail: `${ch.moveSpeed} unit/dtk dapat membuat proyektil musuh hampir mustahil kena.`,
    });
  } else if (ch.moveSpeed < 2.2) {
    items.push({
      level: 'warn',
      title: 'Gerak sangat lambat',
      detail: `${ch.moveSpeed} unit/dtk terasa kaku dan mudah di-kite.`,
    });
  }

  if (ch.radius > 1.2 || ch.radius < 0.25) {
    items.push({
      level: 'warn',
      title: 'Radius hitbox tidak wajar',
      detail: `Radius ${ch.radius} berada di luar rentang nyaman (0.35–0.85).`,
    });
  }

  if (sustainedDps > 75) {
    items.push({
      level: 'danger',
      title: 'DPS sangat tinggi (OP)',
      detail: `DPS rata-rata ${sustainedDps.toFixed(1)}/dtk (TTK Tank hanya ${ttkTank.toFixed(1)} dtk). Pertimbangkan menurunkan damage atau menaikkan reload.`,
    });
  } else if (sustainedDps < 10 && ch.role !== 'support') {
    items.push({
      level: 'warn',
      title: 'DPS terlalu kecil',
      detail: `DPS ${sustainedDps.toFixed(1)}/dtk mungkin terasa kurang berdampak di pertempuran.`,
    });
  }

  if (burstPerShot >= 65) {
    items.push({
      level: 'warn',
      title: 'Burst per serangan besar',
      detail: `${burstPerShot} damage sekali serang bisa memicu one-shot pada hero HP rendah.`,
    });
  }

  if (ch.attack.range > 18) {
    items.push({
      level: 'warn',
      title: 'Jangkauan serangan sangat jauh',
      detail: `Range ${ch.attack.range} hampir melintasi seluruh arena tengah.`,
    });
  } else if (ch.attack.range < 1.8) {
    items.push({
      level: 'warn',
      title: 'Jangkauan sangat pendek',
      detail: `Range ${ch.attack.range} mungkin sulit mengenai target bergerak.`,
    });
  }

  if (ch.skill.cooldown > 0 && ch.skill.cooldown < 2) {
    items.push({
      level: 'danger',
      title: 'Cooldown Skill terlalu cepat',
      detail: `CD ${ch.skill.cooldown}s memungkinkan spam skill terus-menerus.`,
    });
  } else if (ch.skill.cooldown > 20) {
    items.push({
      level: 'warn',
      title: 'Cooldown Skill sangat lama',
      detail: `CD ${ch.skill.cooldown}s membuat skill jarang bisa digunakan dalam ronde cepat.`,
    });
  }

  if (ch.ultimate.ult_cost < 35) {
    items.push({
      level: 'warn',
      title: 'Ultimate terlalu cepat terisi',
      detail: `Ult Cost ${ch.ultimate.ult_cost} DMG akan aktif berkali-kali dalam hitungan detik.`,
    });
  } else if (ch.ultimate.ult_cost > 320) {
    items.push({
      level: 'warn',
      title: 'Ultimate terlalu sulit terisi',
      detail: `Ult Cost ${ch.ultimate.ult_cost} DMG berisiko jarang aktif dalam 1 ronde.`,
    });
  }

  if (ch.skill.status && ch.skill.status.kind === 'stun' && ch.skill.status.duration > 2.2) {
    items.push({
      level: 'danger',
      title: 'Durasi Stun berlebihan',
      detail: `Stun ${ch.skill.status.duration}s di skill biasa terasa tidak adil bagi lawan.`,
    });
  }

  if (ch.ultimate.status && ch.ultimate.status.kind === 'stun' && ch.ultimate.status.duration > 3.2) {
    items.push({
      level: 'warn',
      title: 'Durasi Stun Ultimate sangat panjang',
      detail: `Stun ${ch.ultimate.status.duration}s memberi waktu burst gratis yang sangat besar.`,
    });
  }

  if (ch.reloadSec < 0.25) {
    items.push({
      level: 'warn',
      title: 'Reload sangat instan',
      detail: `Reload ${ch.reloadSec}s membuat manajemen ammo hampir tidak terasa.`,
    });
  }

  if (items.length === 0) {
    items.push({
      level: 'ok',
      title: 'Nilai berada di rentang aman',
      detail: `DPS ${sustainedDps.toFixed(1)}/dtk · HP ${ch.maxHp} · TTK Marksman ${ttkMarksman.toFixed(1)} dtk. Siap diuji lewat Quick Show.`,
    });
  }

  return { burstPerShot, sustainedDps, ttkTank, ttkMarksman, items };
}

export function BalanceEditor({
  configs,
  onConfigsUpdated,
  onQuickShow,
}: BalanceEditorProps) {
  const [characters, setCharacters] = useState<Record<CharacterId, CharacterConfig>>(
    () => structuredClone(configs.characters),
  );
  const [modes, setModes] = useState<Record<ModeId, ModeConfig>>(
    () => structuredClone(configs.modes),
  );
  const [roleFilter, setRoleFilter] = useState<'all' | HeroRole>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedHeroId, setSelectedHeroId] = useState<CharacterId>(
    () => (Object.keys(configs.characters)[0] as CharacterId) ?? 'garo',
  );
  const [activeSlot, setActiveSlot] = useState<AbilitySlot>('attack');
  const [showRawJson, setShowRawJson] = useState(false);
  const [rawJsonDraft, setRawJsonDraft] = useState('');
  const [rawJsonError, setRawJsonError] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync external config updates when not editing locally
  useEffect(() => {
    if (!dirty) {
      setCharacters(structuredClone(configs.characters));
      setModes(structuredClone(configs.modes));
    }
  }, [configs, dirty]);

  const allHeroes = useMemo(() => Object.values(characters), [characters]);

  const filteredHeroes = useMemo(() => {
    return allHeroes.filter((h) => {
      if (roleFilter !== 'all' && h.role !== roleFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          h.name.toLowerCase().includes(q) ||
          h.title.toLowerCase().includes(q) ||
          h.role.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allHeroes, roleFilter, searchQuery]);

  const selectedHero = characters[selectedHeroId] ?? allHeroes[0];

  // Keep raw JSON draft synchronized when switching hero or toggling view
  useEffect(() => {
    if (showRawJson && selectedHero) {
      setRawJsonDraft(JSON.stringify(selectedHero, null, 2));
      setRawJsonError('');
    }
  }, [showRawJson, selectedHeroId]); // eslint-disable-line react-hooks/exhaustive-deps

  const diagnostics = useMemo(
    () => (selectedHero ? computeHeroDiagnostics(selectedHero) : null),
    [selectedHero],
  );

  const sameRoleRival = useMemo(() => {
    if (!selectedHero) return null;
    const peers = allHeroes.filter((h) => h.role === selectedHero.role && h.id !== selectedHero.id);
    return peers[0] ?? selectedHero;
  }, [allHeroes, selectedHero]);

  const markDirty = () => {
    setDirty(true);
    setNotice(null);
  };

  const updateCharNumber = (
    id: CharacterId,
    field: 'maxHp' | 'moveSpeed' | 'radius' | 'maxAmmo' | 'reloadSec' | 'fireCooldownSec' | 'ultCost',
    val: number,
  ) => {
    markDirty();
    setCharacters((prev) => {
      const ch = prev[id];
      const next: CharacterConfig = { ...ch, [field]: val };
      if (field === 'maxAmmo') next.attack = { ...ch.attack, ammo: val };
      if (field === 'reloadSec') next.attack = { ...ch.attack, reload: val };
      if (field === 'ultCost') next.ultimate = { ...ch.ultimate, ult_cost: val };
      return { ...prev, [id]: next };
    });
  };

  const updateAbilityField = <K extends keyof AbilityConfig>(
    id: CharacterId,
    slot: AbilitySlot,
    field: K,
    val: AbilityConfig[K],
  ) => {
    markDirty();
    setCharacters((prev) => {
      const ch = prev[id];
      const nextAb: AbilityConfig = { ...ch[slot], [field]: val };
      const next: CharacterConfig = { ...ch, [slot]: nextAb };
      if (slot === 'attack' && field === 'ammo' && typeof val === 'number') next.maxAmmo = val;
      if (slot === 'attack' && field === 'reload' && typeof val === 'number') next.reloadSec = val;
      if (slot === 'ultimate' && field === 'ult_cost' && typeof val === 'number') next.ultCost = val;
      return { ...prev, [id]: next };
    });
  };

  const updateAbilityStatus = (
    id: CharacterId,
    slot: AbilitySlot,
    patch: { kind?: StatusEffectKind; duration?: number; value?: number | undefined },
  ) => {
    markDirty();
    setCharacters((prev) => {
      const ch = prev[id];
      const cur = ch[slot].status ?? { kind: 'none' as StatusEffectKind, duration: 0 };
      const nextStatus = { ...cur, ...patch };
      return {
        ...prev,
        [id]: {
          ...ch,
          [slot]: {
            ...ch[slot],
            status: nextStatus.kind === 'none' ? { kind: 'none', duration: 0 } : nextStatus,
          },
        },
      };
    });
  };

  const applyRawJsonToHero = () => {
    try {
      const parsed = JSON.parse(rawJsonDraft) as CharacterConfig;
      if (!parsed || typeof parsed !== 'object' || !parsed.attack || !parsed.skill || !parsed.ultimate) {
        setRawJsonError('JSON harus memiliki objek attack, skill, dan ultimate yang lengkap.');
        return;
      }
      parsed.id = selectedHero.id;
      setCharacters((prev) => ({ ...prev, [selectedHero.id]: parsed }));
      markDirty();
      setRawJsonError('');
      setNotice({ kind: 'ok', text: `JSON diterapkan ke ${parsed.name}. Jangan lupa klik Save Config.` });
    } catch (err) {
      setRawJsonError(err instanceof Error ? err.message : 'Format JSON tidak valid.');
    }
  };

  const updateModeField = (id: ModeId, field: keyof ModeConfig, val: number) => {
    markDirty();
    setModes((prev) => ({
      ...prev,
      [id]: { ...prev[id], [field]: val },
    }));
  };

  const persistCurrentConfig = async (): Promise<boolean> => {
    setSaving(true);
    setNotice(null);
    try {
      const r1 = await fetch('/api/config/characters', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(characters),
      });
      if (!r1.ok) {
        const errBody = await r1.json().catch(() => ({}));
        throw new Error(errBody?.error ?? `Gagal menyimpan karakter (HTTP ${r1.status})`);
      }

      const r2 = await fetch('/api/config/modes', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(modes),
      });
      if (!r2.ok) {
        const errBody = await r2.json().catch(() => ({}));
        throw new Error(errBody?.error ?? `Gagal menyimpan mode (HTTP ${r2.status})`);
      }

      const updated = (await r2.json()) as GameConfigsPayload;
      setCharacters(structuredClone(updated.characters));
      setModes(structuredClone(updated.modes));
      setDirty(false);
      onConfigsUpdated(updated);
      setNotice({ kind: 'ok', text: `Tersimpan permanen · Versi ${updated.configVersion}` });
      return true;
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi.',
      });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch('/api/config/reset', { method: 'POST' });
      if (!res.ok) throw new Error(`Gagal reset default (HTTP ${res.status})`);
      const restored = (await res.json()) as GameConfigsPayload;
      setCharacters(structuredClone(restored.characters));
      setModes(structuredClone(restored.modes));
      setDirty(false);
      onConfigsUpdated(restored);
      setNotice({ kind: 'ok', text: `Kembali ke default · Versi ${restored.configVersion}` });
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal mereset konfigurasi.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleExportDownload = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      configVersion: configs.configVersion,
      characters,
      modes,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chaos-blast-config-${configs.configVersion}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice({ kind: 'ok', text: 'File konfigurasi JSON berhasil diunduh.' });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        characters?: Record<CharacterId, CharacterConfig>;
        modes?: Record<ModeId, ModeConfig>;
      };
      if (!parsed.characters && !parsed.modes) {
        throw new Error('File JSON tidak berisi objek "characters" atau "modes".');
      }
      setSaving(true);
      const res = await fetch('/api/config/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody?.error ?? `Gagal impor config (HTTP ${res.status})`);
      }
      const updated = (await res.json()) as GameConfigsPayload;
      setCharacters(structuredClone(updated.characters));
      setModes(structuredClone(updated.modes));
      setDirty(false);
      onConfigsUpdated(updated);
      setNotice({ kind: 'ok', text: `Config berhasil dimuat dari file · Versi ${updated.configVersion}` });
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal membaca file JSON.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickShowClick = async () => {
    if (!selectedHero || !sameRoleRival || !onQuickShow) return;
    if (dirty) {
      const ok = await persistCurrentConfig();
      if (!ok) return;
    }
    onQuickShow(selectedHero.id, sameRoleRival.id);
  };

  const modeIds: ModeId[] = ['duel', 'team_match', 'attack_defend', 'chaos'];
  const ab = selectedHero?.[activeSlot];

  return (
    <div className="mx-auto max-w-[1280px] px-6 py-8">
      {/* Header & Global Save / Import / Export Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-800 pb-6">
        <div>
          <div className="flex flex-wrap items-center gap-x-2 font-mono-tabular text-xs text-zinc-400">
            <span>Data-Driven Balancing</span>
            <span aria-hidden="true">·</span>
            <span>Versi Aktif {configs.configVersion}</span>
            <span aria-hidden="true">·</span>
            <span>{allHeroes.length} Hero</span>
            {dirty && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-amber-400">Ada perubahan belum disimpan</span>
              </>
            )}
          </div>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-zinc-100">
            Balance Configuration Editor
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-zinc-400">
            Pilih hero di sisi kiri untuk mengubah seluruh parameter angka (base stats, attack, skill, ultimate, hitbox, status, jumlah proyektil, hingga JSON mentah).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleImportFile(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            Load JSON
          </button>
          <button
            type="button"
            onClick={handleExportDownload}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Download JSON
          </button>
          <button
            type="button"
            onClick={() => void handleReset()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={() => void persistCurrentConfig()}
            disabled={saving}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
              dirty
                ? 'bg-amber-500 text-zinc-950 hover:bg-amber-400'
                : 'border border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
            }`}
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Menyimpan...' : dirty ? 'Save Config *' : 'Save Config'}
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`mt-4 flex items-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-medium ${
            notice.kind === 'ok'
              ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
              : 'border-rose-500/45 bg-rose-950/35 text-rose-200'
          }`}
        >
          {notice.kind === 'ok' ? (
            <Check className="h-4 w-4 shrink-0" />
          ) : (
            <XCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* 2-Step Workflow: Step 1 Pilih Hero -> Step 2 Detail Balancing */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT: Step 1 - Pilih Hero */}
        <aside className="rounded-xl border border-zinc-800 bg-zinc-900/55 p-4 lg:col-span-4 xl:col-span-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-zinc-200">
              1. Pilih Hero
            </h2>
            <span className="font-mono-tabular text-[11px] text-zinc-500">
              {filteredHeroes.length}/{allHeroes.length}
            </span>
          </div>

          <div className="relative mt-3">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari hero..."
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-1.5 pr-3 pl-8 text-xs text-zinc-100 outline-none focus:border-amber-500"
            />
          </div>

          <div className="mt-2.5 flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setRoleFilter('all')}
              className={`rounded px-2 py-1 text-[10px] font-semibold transition-colors ${
                roleFilter === 'all'
                  ? 'bg-amber-500 text-zinc-950'
                  : 'bg-zinc-950 text-zinc-400 hover:text-zinc-100'
              }`}
            >
              All
            </button>
            {HERO_ROLE_ORDER.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`rounded px-2 py-1 text-[10px] font-semibold transition-colors ${
                  roleFilter === r
                    ? 'bg-amber-500 text-zinc-950'
                    : 'bg-zinc-950 text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {HERO_ROLE_META[r].shortLabel}
              </button>
            ))}
          </div>

          <div className="mt-3 max-h-[640px] space-y-1.5 overflow-y-auto pr-1">
            {filteredHeroes.map((h) => {
              const active = selectedHero?.id === h.id;
              const rMeta = getRoleMeta(h.role);
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => setSelectedHeroId(h.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                    active
                      ? 'border-amber-500 bg-zinc-950'
                      : 'border-zinc-800/80 bg-zinc-950/45 hover:border-zinc-700 hover:bg-zinc-900'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md font-display text-[11px] font-extrabold text-zinc-950"
                      style={{ backgroundColor: h.color }}
                    >
                      {h.name.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-zinc-100">{h.name}</div>
                      <div className="truncate text-[10px]" style={{ color: rMeta.color }}>
                        {rMeta.label}
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 font-mono-tabular text-[10px] text-zinc-500">
                    {h.maxHp} HP
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* RIGHT: Step 2 - Detail Balancing + Quick Diagnosa + Quick Show */}
        {selectedHero && ab && diagnostics && (
          <section className="space-y-5 lg:col-span-8 xl:col-span-9">
            {/* Hero Detail Header */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
              <div className="flex items-center gap-3.5">
                <div
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl font-display text-base font-extrabold text-zinc-950"
                  style={{ backgroundColor: selectedHero.color }}
                >
                  {selectedHero.name.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-2xl font-bold text-zinc-50">
                      2. {selectedHero.name}
                    </h2>
                    <span
                      className="text-xs font-semibold"
                      style={{ color: getRoleMeta(selectedHero.role).color }}
                    >
                      · {getRoleMeta(selectedHero.role).label}
                    </span>
                  </div>
                  <div className="text-xs text-zinc-400">
                    {selectedHero.title} — {selectedHero.summary}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowRawJson((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    showRawJson
                      ? 'border-amber-500 bg-amber-500/15 text-amber-200'
                      : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  <Code2 className="h-3.5 w-3.5" />
                  {showRawJson ? 'Mode Form' : 'Raw JSON'}
                </button>
                {onQuickShow && sameRoleRival && (
                  <button
                    type="button"
                    onClick={() => void handleQuickShowClick()}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950 transition-colors hover:bg-amber-400 whitespace-nowrap"
                    title={`Tonton 1v1 AI: ${selectedHero.name} vs ${sameRoleRival.name} (${getRoleMeta(selectedHero.role).label})`}
                  >
                    <Play className="h-3.5 w-3.5" />
                    Quick Show 1v1 (vs {sameRoleRival.name})
                  </button>
                )}
              </div>
            </div>

            {/* Quick Diagnosa / Penasehat Balance */}
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-display text-sm font-bold uppercase tracking-wider text-amber-300">
                  Quick Diagnosa &amp; Penasehat Balance
                </h3>
                <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono-tabular text-xs text-zinc-300">
                  <span>Burst: <b className="text-zinc-100">{diagnostics.burstPerShot}</b></span>
                  <span>DPS: <b className="text-amber-300">{diagnostics.sustainedDps.toFixed(1)}</b>/dtk</span>
                  <span>TTK Tank (140): <b className="text-sky-300">{diagnostics.ttkTank.toFixed(1)}s</b></span>
                  <span>TTK Marksman (75): <b className="text-rose-300">{diagnostics.ttkMarksman.toFixed(1)}s</b></span>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {diagnostics.items.map((item, idx) => (
                  <div
                    key={idx}
                    className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 text-xs ${
                      item.level === 'danger'
                        ? 'border-rose-500/45 bg-rose-950/25 text-rose-200'
                        : item.level === 'warn'
                          ? 'border-amber-500/40 bg-amber-950/20 text-amber-200'
                          : 'border-emerald-500/35 bg-emerald-950/20 text-emerald-200'
                    }`}
                  >
                    {item.level === 'danger' ? (
                      <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                    ) : item.level === 'warn' ? (
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                    ) : (
                      <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    )}
                    <div>
                      <div className="font-semibold">{item.title}</div>
                      <div className="mt-0.5 text-[11px] opacity-85">{item.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {showRawJson ? (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-200">
                    Raw JSON untuk {selectedHero.name}
                  </span>
                  <button
                    type="button"
                    onClick={applyRawJsonToHero}
                    className="rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-zinc-950 hover:bg-amber-400"
                  >
                    Terapkan JSON ke Hero
                  </button>
                </div>
                {rawJsonError && (
                  <p className="mt-2 text-xs text-rose-400">{rawJsonError}</p>
                )}
                <textarea
                  value={rawJsonDraft}
                  onChange={(e) => setRawJsonDraft(e.target.value)}
                  rows={24}
                  spellCheck={false}
                  className="mt-3 w-full rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono-tabular text-xs leading-relaxed text-zinc-200 outline-none focus:border-amber-500"
                />
              </div>
            ) : (
              <>
                {/* Base Character Stats */}
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
                  <h3 className="font-display text-sm font-bold uppercase tracking-wider text-zinc-200">
                    Stat Dasar Hero
                  </h3>
                  <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4 lg:grid-cols-7">
                    <NumberField
                      label="Max HP"
                      value={selectedHero.maxHp}
                      step={5}
                      onChange={(v) => updateCharNumber(selectedHero.id, 'maxHp', v)}
                    />
                    <NumberField
                      label="Move Speed"
                      value={selectedHero.moveSpeed}
                      step={0.1}
                      onChange={(v) => updateCharNumber(selectedHero.id, 'moveSpeed', v)}
                    />
                    <NumberField
                      label="Hitbox Radius"
                      value={selectedHero.radius}
                      step={0.05}
                      onChange={(v) => updateCharNumber(selectedHero.id, 'radius', v)}
                    />
                    <NumberField
                      label="Max Ammo"
                      value={selectedHero.maxAmmo}
                      step={1}
                      onChange={(v) => updateCharNumber(selectedHero.id, 'maxAmmo', v)}
                    />
                    <NumberField
                      label="Reload (s)"
                      value={selectedHero.reloadSec}
                      step={0.05}
                      onChange={(v) => updateCharNumber(selectedHero.id, 'reloadSec', v)}
                    />
                    <NumberField
                      label="Fire CD (s)"
                      value={selectedHero.fireCooldownSec}
                      step={0.05}
                      onChange={(v) => updateCharNumber(selectedHero.id, 'fireCooldownSec', v)}
                    />
                    <NumberField
                      label="Ult Cost (DMG)"
                      value={selectedHero.ultCost}
                      step={5}
                      onChange={(v) => updateCharNumber(selectedHero.id, 'ultCost', v)}
                    />
                  </div>
                </div>

                {/* Full Ability Editor Tabs */}
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
                    <div className="flex gap-1.5">
                      {(['attack', 'skill', 'ultimate'] as AbilitySlot[]).map((slot) => {
                        const active = activeSlot === slot;
                        const label =
                          slot === 'attack'
                            ? `Attack · ${selectedHero.attack.name}`
                            : slot === 'skill'
                              ? `Skill · ${selectedHero.skill.name}`
                              : `Ultimate · ${selectedHero.ultimate.name}`;
                        return (
                          <button
                            key={slot}
                            type="button"
                            onClick={() => setActiveSlot(slot)}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                              active
                                ? 'border-amber-500 bg-amber-500 text-zinc-950'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                    <span className="font-mono-tabular text-[11px] text-zinc-500">
                      {ab.type}{ab.pattern ? ` / ${ab.pattern}` : ''}
                    </span>
                  </div>

                  {/* Type & Pattern & Core Numbers */}
                  <div className="mt-4">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Parameter Utama &amp; Dimensi
                    </div>
                    <div className="mt-2.5 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4 lg:grid-cols-5">
                      <label className="block">
                        <span className="text-zinc-400">Component Type</span>
                        <select
                          value={ab.type}
                          onChange={(e) =>
                            updateAbilityField(
                              selectedHero.id,
                              activeSlot,
                              'type',
                              e.target.value as AbilityComponentType,
                            )
                          }
                          className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-amber-500"
                        >
                          {ABILITY_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block">
                        <span className="text-zinc-400">Pattern</span>
                        <select
                          value={ab.pattern ?? ''}
                          onChange={(e) =>
                            updateAbilityField(
                              selectedHero.id,
                              activeSlot,
                              'pattern',
                              (e.target.value || undefined) as AbilityConfig['pattern'],
                            )
                          }
                          className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-amber-500"
                        >
                          {PATTERN_OPTIONS.map((p) => (
                            <option key={p || 'none'} value={p}>
                              {p || '(default)'}
                            </option>
                          ))}
                        </select>
                      </label>

                      <NumberField
                        label="Damage"
                        value={ab.damage}
                        step={1}
                        onChange={(v) => updateAbilityField(selectedHero.id, activeSlot, 'damage', v)}
                      />
                      <NumberField
                        label="Heal"
                        value={ab.heal}
                        step={1}
                        onChange={(v) => updateAbilityField(selectedHero.id, activeSlot, 'heal', v)}
                      />
                      <NumberField
                        label="Range / Length"
                        value={ab.range}
                        step={0.2}
                        onChange={(v) => updateAbilityField(selectedHero.id, activeSlot, 'range', v)}
                      />
                      <NumberField
                        label="Radius / Width"
                        value={ab.radius}
                        step={0.1}
                        onChange={(v) => updateAbilityField(selectedHero.id, activeSlot, 'radius', v)}
                      />
                      <NumberField
                        label="Cast Time (s)"
                        value={ab.cast_time}
                        step={0.05}
                        onChange={(v) => updateAbilityField(selectedHero.id, activeSlot, 'cast_time', v)}
                      />
                      <NumberField
                        label="Duration (s)"
                        value={ab.duration}
                        step={0.1}
                        onChange={(v) => updateAbilityField(selectedHero.id, activeSlot, 'duration', v)}
                      />
                      <NumberField
                        label="Cooldown (s)"
                        value={ab.cooldown}
                        step={0.25}
                        onChange={(v) => updateAbilityField(selectedHero.id, activeSlot, 'cooldown', v)}
                      />
                      <NumberField
                        label="Ult Cost (DMG)"
                        value={ab.ult_cost}
                        step={5}
                        onChange={(v) => updateAbilityField(selectedHero.id, activeSlot, 'ult_cost', v)}
                      />
                      <NumberField
                        label="Proj Speed"
                        value={ab.projectile_speed}
                        step={0.5}
                        onChange={(v) =>
                          updateAbilityField(selectedHero.id, activeSlot, 'projectile_speed', v)
                        }
                      />
                      <NumberField
                        label="Ammo"
                        value={ab.ammo}
                        step={1}
                        onChange={(v) => updateAbilityField(selectedHero.id, activeSlot, 'ammo', v)}
                      />
                      <NumberField
                        label="Reload (s)"
                        value={ab.reload}
                        step={0.05}
                        onChange={(v) => updateAbilityField(selectedHero.id, activeSlot, 'reload', v)}
                      />
                      <NumberField
                        label="Jumlah (count)"
                        value={ab.count ?? 0}
                        step={1}
                        onChange={(v) =>
                          updateAbilityField(
                            selectedHero.id,
                            activeSlot,
                            'count',
                            v > 0 ? Math.round(v) : undefined,
                          )
                        }
                      />
                      <NumberField
                        label="Spread (deg)"
                        value={ab.spread_deg ?? 0}
                        step={1}
                        onChange={(v) =>
                          updateAbilityField(selectedHero.id, activeSlot, 'spread_deg', v || undefined)
                        }
                      />
                    </div>
                  </div>

                  {/* Advanced Modular Fields */}
                  <div className="mt-5 border-t border-zinc-800 pt-4">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Parameter Lanjutan (Geometri, Gerak, Charge, Multiplier &amp; Summon)
                    </div>
                    <div className="mt-2.5 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4 lg:grid-cols-5">
                      <NumberField
                        label="Cone Angle (deg)"
                        value={ab.cone_deg ?? 0}
                        step={5}
                        onChange={(v) =>
                          updateAbilityField(selectedHero.id, activeSlot, 'cone_deg', v || undefined)
                        }
                      />
                      <NumberField
                        label="Min Range"
                        value={ab.min_range ?? 0}
                        step={0.2}
                        onChange={(v) =>
                          updateAbilityField(selectedHero.id, activeSlot, 'min_range', v || undefined)
                        }
                      />
                      <NumberField
                        label="Bounces"
                        value={ab.bounces ?? 0}
                        step={1}
                        onChange={(v) =>
                          updateAbilityField(
                            selectedHero.id,
                            activeSlot,
                            'bounces',
                            v > 0 ? Math.round(v) : undefined,
                          )
                        }
                      />
                      <NumberField
                        label="Flight Time (s)"
                        value={ab.flight_time ?? 0}
                        step={0.05}
                        onChange={(v) =>
                          updateAbilityField(selectedHero.id, activeSlot, 'flight_time', v || undefined)
                        }
                      />
                      <NumberField
                        label="Tick Interval (s)"
                        value={ab.tick_interval ?? 0}
                        step={0.05}
                        onChange={(v) =>
                          updateAbilityField(selectedHero.id, activeSlot, 'tick_interval', v || undefined)
                        }
                      />
                      <NumberField
                        label="Move Speed"
                        value={ab.move_speed ?? 0}
                        step={0.5}
                        onChange={(v) =>
                          updateAbilityField(selectedHero.id, activeSlot, 'move_speed', v || undefined)
                        }
                      />
                      <NumberField
                        label="Delay Detonate (s)"
                        value={ab.delay_detonate ?? 0}
                        step={0.1}
                        onChange={(v) =>
                          updateAbilityField(
                            selectedHero.id,
                            activeSlot,
                            'delay_detonate',
                            v || undefined,
                          )
                        }
                      />
                      <NumberField
                        label="Max Summons"
                        value={ab.max_summons ?? 0}
                        step={1}
                        onChange={(v) =>
                          updateAbilityField(
                            selectedHero.id,
                            activeSlot,
                            'max_summons',
                            v > 0 ? Math.round(v) : undefined,
                          )
                        }
                      />
                      <label className="block">
                        <span className="text-zinc-400">Summon Kind</span>
                        <select
                          value={ab.summon_kind ?? ''}
                          onChange={(e) =>
                            updateAbilityField(
                              selectedHero.id,
                              activeSlot,
                              'summon_kind',
                              (e.target.value || undefined) as AbilityConfig['summon_kind'],
                            )
                          }
                          className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-amber-500"
                        >
                          {SUMMON_KIND_OPTIONS.map((k) => (
                            <option key={k || 'none'} value={k}>
                              {k || '(none)'}
                            </option>
                          ))}
                        </select>
                      </label>
                      <NumberField
                        label="Lifesteal Ratio"
                        value={ab.lifesteal_ratio ?? 0}
                        step={0.05}
                        onChange={(v) =>
                          updateAbilityField(
                            selectedHero.id,
                            activeSlot,
                            'lifesteal_ratio',
                            v || undefined,
                          )
                        }
                      />
                      <NumberField
                        label="Reflect Dmg Ratio"
                        value={ab.reflect_damage_ratio ?? 0}
                        step={0.05}
                        onChange={(v) =>
                          updateAbilityField(
                            selectedHero.id,
                            activeSlot,
                            'reflect_damage_ratio',
                            v || undefined,
                          )
                        }
                      />
                      <NumberField
                        label="Speed Mult"
                        value={ab.speed_mult ?? 0}
                        step={0.05}
                        onChange={(v) =>
                          updateAbilityField(selectedHero.id, activeSlot, 'speed_mult', v || undefined)
                        }
                      />
                      <NumberField
                        label="Range Mult"
                        value={ab.range_mult ?? 0}
                        step={0.05}
                        onChange={(v) =>
                          updateAbilityField(selectedHero.id, activeSlot, 'range_mult', v || undefined)
                        }
                      />
                      <NumberField
                        label="Fire Rate Mult"
                        value={ab.fire_rate_mult ?? 0}
                        step={0.05}
                        onChange={(v) =>
                          updateAbilityField(
                            selectedHero.id,
                            activeSlot,
                            'fire_rate_mult',
                            v || undefined,
                          )
                        }
                      />
                      <NumberField
                        label="Execute Bonus Max"
                        value={ab.execute_bonus_max ?? 0}
                        step={0.1}
                        onChange={(v) =>
                          updateAbilityField(
                            selectedHero.id,
                            activeSlot,
                            'execute_bonus_max',
                            v || undefined,
                          )
                        }
                      />
                      <NumberField
                        label="Charge Max (s)"
                        value={ab.charge_max_sec ?? 0}
                        step={0.1}
                        onChange={(v) =>
                          updateAbilityField(
                            selectedHero.id,
                            activeSlot,
                            'charge_max_sec',
                            v || undefined,
                          )
                        }
                      />
                      <NumberField
                        label="Charge Dmg Mult"
                        value={ab.charge_damage_mult ?? 0}
                        step={0.1}
                        onChange={(v) =>
                          updateAbilityField(
                            selectedHero.id,
                            activeSlot,
                            'charge_damage_mult',
                            v || undefined,
                          )
                        }
                      />
                      <NumberField
                        label="Charge Range Mult"
                        value={ab.charge_range_mult ?? 0}
                        step={0.1}
                        onChange={(v) =>
                          updateAbilityField(
                            selectedHero.id,
                            activeSlot,
                            'charge_range_mult',
                            v || undefined,
                          )
                        }
                      />
                    </div>
                  </div>

                  {/* Flags & Status Effect */}
                  <div className="mt-5 grid grid-cols-1 gap-4 border-t border-zinc-800 pt-4 md:grid-cols-2">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        Properti Boolean
                      </div>
                      <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
                        {(
                          [
                            ['pierce_walls', 'Tembus Tembok'],
                            ['pierce_players', 'Tembus Musuh'],
                            ['reflect_projectiles', 'Pantul Proyektil'],
                            ['blocks_projectiles', 'Blokir Proyektil'],
                            ['follow_owner', 'Ikuti Pemain'],
                          ] as const
                        ).map(([key, label]) => (
                          <label
                            key={key}
                            className="flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/75 px-3 py-2 text-zinc-200 hover:border-zinc-700"
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(ab[key])}
                              onChange={(e) =>
                                updateAbilityField(selectedHero.id, activeSlot, key, e.target.checked)
                              }
                              className="accent-amber-500"
                            />
                            <span>{label}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        Status Effect
                      </div>
                      <div className="mt-2.5 grid grid-cols-3 gap-2.5 text-xs">
                        <label className="block">
                          <span className="text-zinc-400">Jenis</span>
                          <select
                            value={ab.status?.kind ?? 'none'}
                            onChange={(e) =>
                              updateAbilityStatus(selectedHero.id, activeSlot, {
                                kind: e.target.value as StatusEffectKind,
                              })
                            }
                            className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-100 outline-none focus:border-amber-500"
                          >
                            {STATUS_KINDS.map((sk) => (
                              <option key={sk} value={sk}>
                                {sk}
                              </option>
                            ))}
                          </select>
                        </label>
                        <NumberField
                          label="Durasi (s)"
                          value={ab.status?.duration ?? 0}
                          step={0.1}
                          onChange={(v) =>
                            updateAbilityStatus(selectedHero.id, activeSlot, { duration: v })
                          }
                        />
                        <NumberField
                          label="Value / Kekuatan"
                          value={ab.status?.value ?? 0}
                          step={0.1}
                          onChange={(v) =>
                            updateAbilityStatus(selectedHero.id, activeSlot, {
                              value: v !== 0 ? v : undefined,
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}
          </section>
        )}
      </div>

      {/* Mode Rules */}
      <h2 className="mt-10 font-display text-xl font-bold text-zinc-100">Mode Parameters</h2>
      <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2">
        {modeIds.map((id) => {
          const m = modes[id];
          return (
            <div key={id} className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
              <div className="border-b border-zinc-800 pb-3">
                <h3 className="font-display text-lg font-bold text-zinc-100">{m.name}</h3>
                <p className="mt-0.5 text-xs text-zinc-400">{m.description}</p>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                <NumberField
                  label="Duration (s)"
                  value={m.roundDurationSec}
                  step={10}
                  onChange={(v) => updateModeField(id, 'roundDurationSec', v)}
                />
                <NumberField
                  label="Respawn (s)"
                  value={m.respawnSec}
                  step={1}
                  onChange={(v) => updateModeField(id, 'respawnSec', v)}
                />
                {id === 'duel' && (
                  <NumberField
                    label="Best Of"
                    value={m.bestOf}
                    step={2}
                    onChange={(v) => updateModeField(id, 'bestOf', v)}
                  />
                )}
                {id === 'team_match' && (
                  <NumberField
                    label="Target Kills"
                    value={m.targetKills}
                    step={1}
                    onChange={(v) => updateModeField(id, 'targetKills', v)}
                  />
                )}
                {id === 'attack_defend' && (
                  <>
                    <NumberField
                      label="Capture Target (s)"
                      value={m.targetCaptureSec}
                      step={2}
                      onChange={(v) => updateModeField(id, 'targetCaptureSec', v)}
                    />
                    <NumberField
                      label="Atk Wave (s)"
                      value={m.attackerRespawnWaveSec}
                      step={1}
                      onChange={(v) => updateModeField(id, 'attackerRespawnWaveSec', v)}
                    />
                  </>
                )}
                {id === 'chaos' && (
                  <NumberField
                    label="Mutator Interval (s)"
                    value={m.modifierIntervalSec}
                    step={5}
                    onChange={(v) => updateModeField(id, 'modifierIntervalSec', v)}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function NumberField({
  label,
  value,
  step,
  onChange,
}: {
  label: string;
  value: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="truncate text-[11px] text-zinc-400">{label}</span>
      <input
        type="number"
        step={step}
        value={value}
        onChange={(e) => {
          const n = parseFloat(e.target.value);
          if (!Number.isNaN(n)) onChange(n);
        }}
        className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 font-mono-tabular text-xs text-zinc-100 outline-none transition-colors focus:border-amber-500"
      />
    </label>
  );
}
