import { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw, Trash2 } from 'lucide-react';
import type { CharacterId, HeroRole } from '../../shared/types';

interface CharacterStat {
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

interface TelemetryData {
  sessionId: string;
  totalMatches: number;
  totalPlayerRounds: number;
  avgDurationSec: number;
  characterStats: CharacterStat[];
  recentMatches: Array<Record<string, string>>;
  killPoints: Array<{ x: number; z: number; actor: string; matchId: string }>;
}

const HERO_META: Record<CharacterId, { name: string; role: HeroRole; roleLabel: string }> = {
  garo: { name: 'Garo', role: 'tank', roleLabel: 'Tank' },
  bastion: { name: 'Bastion', role: 'tank', roleLabel: 'Tank' },
  rex: { name: 'Rex', role: 'tank', roleLabel: 'Tank' },
  titan: { name: 'Titan', role: 'tank', roleLabel: 'Tank' },
  ember: { name: 'Ember', role: 'damage_dealer', roleLabel: 'Damage Dealer' },
  vex: { name: 'Vex', role: 'damage_dealer', roleLabel: 'Damage Dealer' },
  blaze: { name: 'Blaze', role: 'damage_dealer', roleLabel: 'Damage Dealer' },
  kronos: { name: 'Kronos', role: 'damage_dealer', roleLabel: 'Damage Dealer' },
  nyx: { name: 'Nyx', role: 'assassin', roleLabel: 'Assassin' },
  viper: { name: 'Viper', role: 'assassin', roleLabel: 'Assassin' },
  ghost: { name: 'Ghost', role: 'assassin', roleLabel: 'Assassin' },
  kestrel: { name: 'Kestrel', role: 'marksman', roleLabel: 'Marksman' },
  tala: { name: 'Tala', role: 'marksman', roleLabel: 'Marksman' },
  orion: { name: 'Orion', role: 'marksman', roleLabel: 'Marksman' },
  solaris: { name: 'Solaris', role: 'marksman', roleLabel: 'Marksman' },
  boomer: { name: 'Boomer', role: 'artillery', roleLabel: 'Artillery' },
  fuse: { name: 'Fuse', role: 'artillery', roleLabel: 'Artillery' },
  quake: { name: 'Quake', role: 'artillery', roleLabel: 'Artillery' },
  magna: { name: 'Magna', role: 'controller', roleLabel: 'Controller' },
  tesla: { name: 'Tesla', role: 'controller', roleLabel: 'Controller' },
  gale: { name: 'Gale', role: 'controller', roleLabel: 'Controller' },
  frost: { name: 'Frost', role: 'controller', roleLabel: 'Controller' },
  mira: { name: 'Mira', role: 'support', roleLabel: 'Support' },
  lumen: { name: 'Lumen', role: 'support', roleLabel: 'Support' },
  bard: { name: 'Bard', role: 'support', roleLabel: 'Support' },
};

export function TelemetryPanel() {
  const [data, setData] = useState<TelemetryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [clearing, setClearing] = useState(false);
  const [roleFilter, setRoleFilter] = useState<'all' | HeroRole>('all');

  const loadTelemetry = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/telemetry');
      const json = (await res.json()) as TelemetryData;
      setData(json);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTelemetry();
  }, [loadTelemetry]);

  const handleClear = async () => {
    setClearing(true);
    try {
      const res = await fetch('/api/logs/clear', { method: 'POST' });
      const json = (await res.json()) as TelemetryData;
      setData(json);
    } finally {
      setClearing(false);
    }
  };

  const getBalanceVerdict = (stat: CharacterStat) => {
    if (stat.picks === 0) return { label: 'No Samples', cls: 'text-zinc-500' };
    const pct = stat.winRate * 100;
    if (pct >= 45 && pct <= 55) return { label: 'Balanced (45–55%)', cls: 'text-emerald-400' };
    if (pct > 55) return { label: 'Overperforming', cls: 'text-amber-400' };
    return { label: 'Underperforming', cls: 'text-rose-400' };
  };

  const filteredStats =
    data?.characterStats.filter((st) =>
      roleFilter === 'all' ? true : HERO_META[st.character]?.role === roleFilter,
    ) ?? [];

  // Compute map zone kill distribution
  const zoneCounts = { center: 0, teamA: 0, teamB: 0, north: 0, south: 0 };
  if (data?.killPoints) {
    for (const kp of data.killPoints) {
      if (Math.hypot(kp.x, kp.z) <= 5.5) zoneCounts.center++;
      else if (kp.x < -5.5) zoneCounts.teamA++;
      else if (kp.x > 5.5) zoneCounts.teamB++;
      else if (kp.z < 0) zoneCounts.north++;
      else zoneCounts.south++;
    }
  }
  const totalKp = Math.max(1, data?.killPoints.length ?? 0);

  // Auto-generated actionable balance insights
  const insights: Array<{ tone: 'warn' | 'info' | 'good' | 'danger'; title: string; detail: string }> = [];
  if (data) {
    const picked = data.characterStats.filter((s) => s.picks > 0);
    if (picked.length === 0) {
      insights.push({
        tone: 'info',
        title: 'Belum ada data match',
        detail: 'Mainkan minimal 1 ronde (Duel, Team Match, Custom, atau NPC vs NPC) agar sistem bisa menghasilkan saran balancing otomatis.',
      });
    } else {
      const op = [...picked].filter((s) => s.picks >= 2 && s.winRate > 0.6).sort((a, b) => b.winRate - a.winRate)[0];
      if (op) {
        insights.push({
          tone: 'warn',
          title: `${HERO_META[op.character]?.name ?? op.character} terlalu dominan (${(op.winRate * 100).toFixed(0)}% WR)`,
          detail: `Saran: kurangi damage atau HP sebesar 5–10% di tab Balance Config (DPS saat ini ${op.avgDamagePerSecAlive.toFixed(1)}).`,
        });
      }
      const weak = [...picked].filter((s) => s.picks >= 2 && s.winRate < 0.4).sort((a, b) => a.winRate - b.winRate)[0];
      if (weak) {
        insights.push({
          tone: 'danger',
          title: `${HERO_META[weak.character]?.name ?? weak.character} kurang kompetitif (${(weak.winRate * 100).toFixed(0)}% WR)`,
          detail: `Saran: naikkan HP/damage atau kurangi cooldown skill di tab Balance Config.`,
        });
      }
      const lowUlt = [...picked].find((s) => s.picks >= 2 && s.avgUltUses < 0.4);
      if (lowUlt) {
        insights.push({
          tone: 'info',
          title: `Ult ${HERO_META[lowUlt.character]?.name ?? lowUlt.character} jarang terpakai (${lowUlt.avgUltUses.toFixed(1)}/ronde)`,
          detail: `Saran: turunkan ult_cost agar player lebih sering merasakan ultimate hero ini.`,
        });
      }
      const lowAcc = [...picked].find((s) => s.picks >= 2 && s.avgAccuracy > 0 && s.avgAccuracy < 0.25);
      if (lowAcc) {
        insights.push({
          tone: 'info',
          title: `Akurasi ${HERO_META[lowAcc.character]?.name ?? lowAcc.character} rendah (${(lowAcc.avgAccuracy * 100).toFixed(0)}%)`,
          detail: `Saran: perbesar radius proyektil atau kecepatan peluru (projectile_speed) agar lebih nyaman dipakai.`,
        });
      }
      if (data.killPoints.length > 0) {
        const entries: Array<[string, number]> = [
          ['Center Objective', zoneCounts.center],
          ['Team A Side', zoneCounts.teamA],
          ['Team B Side', zoneCounts.teamB],
          ['North Flank', zoneCounts.north],
          ['South Flank', zoneCounts.south],
        ];
        entries.sort((a, b) => b[1] - a[1]);
        const [hotName, hotCount] = entries[0];
        insights.push({
          tone: 'good',
          title: `Zona tersengit: ${hotName} (${Math.round((hotCount / totalKp) * 100)}% kill)`,
          detail: hotName === 'Center Objective'
            ? 'Pertempuran terpusat di objektif tengah — desain map sudah mendorong kontes yang sehat.'
            : `Banyak eliminasi terjadi di ${hotName}. Pertimbangkan mengecek posisi cover/spawn jika berat sebelah.`,
        });
      }
    }
  }

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-6">
        <div>
          <div className="text-xs font-mono-tabular text-zinc-400">
            Server CSV Telemetry · {data?.sessionId ?? 'Loading session'}
          </div>
          <h1 className="mt-1 font-display text-3xl font-bold text-zinc-100">
            Playtest Analytics & Insights
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Every completed round automatically appends rows to <span className="font-mono-tabular text-zinc-300">matches.csv</span>, <span className="font-mono-tabular text-zinc-300">player_rounds.csv</span>, and <span className="font-mono-tabular text-zinc-300">events.csv</span>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => void loadTelemetry()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <a
            href="/api/logs/matches.csv"
            download="matches.csv"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            <Download className="h-3.5 w-3.5" />
            matches.csv
          </a>
          <a
            href="/api/logs/player_rounds.csv"
            download="player_rounds.csv"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            <Download className="h-3.5 w-3.5" />
            player_rounds.csv
          </a>
          <a
            href="/api/logs/events.csv"
            download="events.csv"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            <Download className="h-3.5 w-3.5" />
            events.csv
          </a>
          <button
            onClick={() => void handleClear()}
            disabled={clearing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-950/60"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Logs
          </button>
        </div>
      </div>

      {loading && !data ? (
        <div className="py-12 text-sm text-zinc-400">Loading telemetry...</div>
      ) : data ? (
        <div className="mt-8 space-y-6">
          {/* Quick Insights & Balance Suggestions */}
          <div className="rounded-xl border border-amber-500/30 bg-amber-950/15 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-amber-300">
                Ringkasan Cepat & Saran Balancing
              </h2>
              <span className="text-xs text-zinc-400">Otomatis dari data ronde & heatmap</span>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
              {insights.map((ins, i) => (
                <div
                  key={i}
                  className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                    ins.tone === 'warn'
                      ? 'border-amber-500/40 bg-zinc-950/70'
                      : ins.tone === 'danger'
                        ? 'border-rose-500/40 bg-zinc-950/70'
                        : ins.tone === 'good'
                          ? 'border-emerald-500/40 bg-zinc-950/70'
                          : 'border-sky-500/35 bg-zinc-950/70'
                  }`}
                >
                  <div
                    className={`font-semibold ${
                      ins.tone === 'warn'
                        ? 'text-amber-300'
                        : ins.tone === 'danger'
                          ? 'text-rose-300'
                          : ins.tone === 'good'
                            ? 'text-emerald-300'
                            : 'text-sky-300'
                    }`}
                  >
                    {ins.title}
                  </div>
                  <div className="mt-0.5 text-zinc-300">{ins.detail}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Summary Strip */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
              <div className="text-xs text-zinc-400">Logged Rounds</div>
              <div className="mt-1 font-mono-tabular text-2xl font-bold text-zinc-100">
                {data.totalMatches}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
              <div className="text-xs text-zinc-400">Player Round Samples</div>
              <div className="mt-1 font-mono-tabular text-2xl font-bold text-zinc-100">
                {data.totalPlayerRounds}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
              <div className="text-xs text-zinc-400">Average Round Duration</div>
              <div className="mt-1 font-mono-tabular text-2xl font-bold text-zinc-100">
                {data.avgDurationSec.toFixed(1)}s
              </div>
            </div>
          </div>

          {/* Plain-Language Guide */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 px-5 py-3 text-xs text-zinc-400">
            <span className="font-semibold text-zinc-200">Cara Baca Cepat: </span>
            <span className="text-emerald-400 font-medium">Win % 45–55%</span> = seimbang ·{' '}
            <span className="text-amber-300 font-medium">DPS</span> = damage rata-rata per detik hidup ·{' '}
            <span className="text-sky-300 font-medium">Acc %</span> = rasio tembakan kena ·{' '}
            <span className="text-cyan-300 font-medium">Ult/Rd</span> = seberapa sering ultimate aktif per ronde ·{' '}
            <span className="text-rose-300 font-medium">Heatmap</span> = titik merah adalah lokasi kill (tengah = objektif, kiri = Team A, kanan = Team B).
          </div>

          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            {/* Hero Meta Table */}
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold text-zinc-100">
                  Hero Win Rate & Ability Efficiency
                </h2>
                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-zinc-950 p-1 text-xs">
                  {(['all', 'damage_dealer', 'tank', 'assassin', 'marksman', 'artillery', 'controller', 'support'] as const).map((r) => (
                    <button
                      key={r}
                      onClick={() => setRoleFilter(r)}
                      className={`rounded-md px-2 py-1 font-medium transition-colors whitespace-nowrap ${
                        roleFilter === r
                          ? 'bg-amber-500 text-zinc-950'
                          : 'text-zinc-400 hover:text-zinc-100'
                      }`}
                    >
                      {r === 'all' ? 'All' : r.replace('_', ' ')}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-zinc-800 text-xs text-zinc-400">
                    <tr>
                      <th className="py-2">Hero</th>
                      <th className="py-2">Role</th>
                      <th className="py-2 text-right">Picks</th>
                      <th className="py-2 text-right">Win %</th>
                      <th className="py-2 text-right">Kills</th>
                      <th className="py-2 text-right">DPS</th>
                      <th className="py-2 text-right">Acc %</th>
                      <th className="py-2 text-right">Skill/Rd</th>
                      <th className="py-2 text-right">Ult/Rd</th>
                      <th className="py-2 text-right">Ult DMG</th>
                      <th className="py-2 pl-4">Balance Window</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800 font-mono-tabular text-xs">
                    {filteredStats.map((st) => {
                      const verdict = getBalanceVerdict(st);
                      const meta = HERO_META[st.character] ?? {
                        name: st.character,
                        roleLabel: '-',
                      };
                      return (
                        <tr key={st.character}>
                          <td className="py-2.5 font-sans text-sm font-medium text-zinc-100">
                            {meta.name}
                          </td>
                          <td className="py-2.5 font-sans text-xs text-zinc-400">
                            {meta.roleLabel}
                          </td>
                          <td className="py-2.5 text-right text-zinc-300">{st.picks}</td>
                          <td className="py-2.5 text-right font-semibold text-zinc-100">
                            {(st.winRate * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 text-right text-zinc-300">
                            {st.avgKills.toFixed(2)}
                          </td>
                          <td className="py-2.5 text-right text-zinc-300">
                            {st.avgDamagePerSecAlive.toFixed(1)}
                          </td>
                          <td className="py-2.5 text-right text-zinc-300">
                            {(st.avgAccuracy * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 text-right text-amber-300">
                            {st.avgSkillUses.toFixed(1)}
                          </td>
                          <td className="py-2.5 text-right text-cyan-300">
                            {st.avgUltUses.toFixed(1)}
                          </td>
                          <td className="py-2.5 text-right text-zinc-300">
                            {st.avgUltDamage.toFixed(0)}
                          </td>
                          <td className={`py-2.5 pl-4 font-sans text-xs font-medium ${verdict.cls}`}>
                            {verdict.label}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 40x40 Kill Heatmap with Quadrant Density Overlay */}
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 lg:col-span-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-zinc-100">Kill Heatmap</h2>
                <span className="font-mono-tabular text-xs text-zinc-400">
                  {data.killPoints.length} kills
                </span>
              </div>
              <div className="mt-4 flex justify-center">
                <svg
                  viewBox="-20 -20 40 40"
                  className="h-60 w-60 rounded-lg border border-zinc-800 bg-zinc-950"
                >
                  {/* Zone heat shading */}
                  <rect x="-20" y="-20" width="14.5" height="40" fill={`rgba(56,189,248,${Math.min(0.28, (zoneCounts.teamA / totalKp) * 0.6)})`} />
                  <rect x="5.5" y="-20" width="14.5" height="40" fill={`rgba(244,63,94,${Math.min(0.28, (zoneCounts.teamB / totalKp) * 0.6)})`} />
                  <rect x="-5.5" y="-20" width="11" height="14.5" fill={`rgba(251,191,36,${Math.min(0.24, (zoneCounts.north / totalKp) * 0.6)})`} />
                  <rect x="-5.5" y="5.5" width="11" height="14.5" fill={`rgba(251,191,36,${Math.min(0.24, (zoneCounts.south / totalKp) * 0.6)})`} />
                  <circle cx="0" cy="0" r="5.5" fill={`rgba(244,63,94,${Math.min(0.32, (zoneCounts.center / totalKp) * 0.65)})`} stroke="rgba(56,189,248,0.45)" strokeWidth="0.25" />

                  <line x1="-20" y1="0" x2="20" y2="0" stroke="rgba(148,163,184,0.18)" strokeWidth="0.18" />
                  <line x1="0" y1="-20" x2="0" y2="20" stroke="rgba(148,163,184,0.18)" strokeWidth="0.18" />

                  {data.killPoints.map((kp, i) => (
                    <circle
                      key={i}
                      cx={kp.x}
                      cy={kp.z}
                      r={1.05}
                      fill="rgba(244, 63, 94, 0.55)"
                      stroke="rgba(251, 113, 133, 0.9)"
                      strokeWidth={0.14}
                    />
                  ))}

                  {/* Zone labels */}
                  <text x="-13" y="-17.2" fill="#7dd3fc" fontSize="1.9" textAnchor="middle" fontWeight="bold">TEAM A</text>
                  <text x="13" y="-17.2" fill="#fda4af" fontSize="1.9" textAnchor="middle" fontWeight="bold">TEAM B</text>
                  <text x="0" y="-17.2" fill="#fcd34d" fontSize="1.6" textAnchor="middle">NORTH</text>
                  <text x="0" y="18.6" fill="#fcd34d" fontSize="1.6" textAnchor="middle">SOUTH</text>
                  <text x="0" y="0.6" fill="#e4e4e7" fontSize="1.6" textAnchor="middle" fontWeight="bold">MID</text>
                </svg>
              </div>
              {data.killPoints.length === 0 ? (
                <p className="mt-3 text-center text-xs text-zinc-500">
                  Belum ada kill tercatat. Mainkan ronde untuk melihat titik panas pertarungan.
                </p>
              ) : (
                <div className="mt-3 grid grid-cols-3 gap-1.5 font-mono-tabular text-[11px] text-center">
                  <div className="rounded bg-zinc-950/80 py-1 text-sky-300">
                    A: {Math.round((zoneCounts.teamA / totalKp) * 100)}%
                  </div>
                  <div className="rounded bg-zinc-950/80 py-1 text-rose-300">
                    Mid: {Math.round((zoneCounts.center / totalKp) * 100)}%
                  </div>
                  <div className="rounded bg-zinc-950/80 py-1 text-rose-400">
                    B: {Math.round((zoneCounts.teamB / totalKp) * 100)}%
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Recent Matches */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
            <h2 className="font-display text-lg font-bold text-zinc-100">Recent Logged Rounds</h2>
            {data.recentMatches.length === 0 ? (
              <p className="mt-3 text-sm text-zinc-400">
                No completed rounds logged yet. Play a round in the arena to populate CSV telemetry.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-800 text-zinc-400">
                    <tr>
                      <th className="py-2">Match ID</th>
                      <th className="py-2">Mode</th>
                      <th className="py-2">Map</th>
                      <th className="py-2">Config</th>
                      <th className="py-2 text-right">Duration</th>
                      <th className="py-2">Winner</th>
                      <th className="py-2">Reason</th>
                      <th className="py-2">Team A</th>
                      <th className="py-2">Team B</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800 font-mono-tabular">
                    {data.recentMatches.map((m, idx) => (
                      <tr key={idx}>
                        <td className="py-2.5 text-zinc-200">{m.match_id}</td>
                        <td className="py-2.5 text-zinc-300">{m.mode}</td>
                        <td className="py-2.5 text-zinc-400">{m.map}</td>
                        <td className="py-2.5 text-zinc-400">{m.config_version}</td>
                        <td className="py-2.5 text-right text-zinc-200">{m.duration_sec}s</td>
                        <td className="py-2.5 font-semibold text-amber-400">{m.winner_team}</td>
                        <td className="py-2.5 text-zinc-400">{m.end_reason}</td>
                        <td className="py-2.5 text-sky-300">{m.team_a_comp}</td>
                        <td className="py-2.5 text-rose-300">{m.team_b_comp}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
