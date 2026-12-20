import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  Crown,
  Crosshair,
  Eye,
  Flame,
  Heart,
  LogOut,
  Medal,
  Mic,
  MicOff,
  Pause,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Smartphone,
  Smile,
  Swords,
  Target,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type {
  ChaosModifierId,
  CharacterId,
  CombatEventNotice,
  EmoteId,
  GameConfigsPayload,
  MedalTier,
  PlayerInput,
  PracticeAction,
  RoomStateSnapshot,
} from '../../shared/types';
import { getBattleSpellMeta } from '../../shared/spells';
import { ArenaEngine, type GraphicsQuality, type HudProjectionUpdate } from '../game/ArenaEngine';
import { battleMusic } from '../game/battleMusic';
import { soundEngine } from '../game/sound';
import { voiceOver } from '../game/voiceOver';

interface ArenaViewportProps {
  playerId: string;
  isSpectator: boolean;
  pingMs: number;
  configs: GameConfigsPayload;
  roomState: RoomStateSnapshot;
  registerSnapshotListener: (fn: ((snap: RoomStateSnapshot) => void) | null) => void;
  onSendInput: (input: PlayerInput) => void;
  onSendEmote: (emoteId: EmoteId) => void;
  onPracticeAction: (action: PracticeAction) => void;
  onSetSimSpeed: (speed: 1 | 1.5 | 2) => void;
  onTogglePause: () => void;
  onNextRound: () => void;
  onReturnLobby: () => void;
  onLeaveRoom: () => void;
}

const MODIFIER_LABELS: Record<ChaosModifierId, string> = {
  none: 'Standard Rules',
  ricochet: 'Ricochet Bullets',
  speed_boost: '1.5x Move Speed',
  double_damage: '2x Damage',
  infinite_ammo: 'No Reload',
  destructible_walls: 'Destructible Walls',
};

const EMOTE_OPTIONS: Array<{ id: EmoteId; key: string; label: string; color: string }> = [
  { id: 'gg', key: '1', label: 'GG!', color: '#38bdf8' },
  { id: 'wp', key: '2', label: 'Well Played!', color: '#22c55e' },
  { id: 'laugh', key: '3', label: 'HAHAHA!', color: '#fbbf24' },
  { id: 'taunt', key: '4', label: 'Recall?', color: '#c084fc' },
  { id: 'danger', key: '5', label: 'Watch Out!', color: '#fb923c' },
  { id: 'fire', key: '6', label: 'ON FIRE!', color: '#f43f5e' },
];

interface BannerNotice {
  id: string;
  title: string;
  subtext: string;
  color: string;
  tier: string;
}

interface KillFeedItem {
  id: string;
  killerName: string;
  victimName: string;
  killerHero: string;
  victimHero: string;
  assists: string;
}

interface ActorHudDomNode {
  root: HTMLDivElement;
  emoteEl: HTMLDivElement;
  statusEl: HTMLDivElement;
  castWrapEl: HTMLDivElement;
  castFillEl: HTMLDivElement;
  nameEl: HTMLDivElement;
  nameText: Text;
  ultBadgeEl: HTMLSpanElement;
  streakBadgeEl: HTMLSpanElement;
  hpFillEl: HTMLDivElement;
  hpNumEl: HTMLDivElement;
}

function createActorHudDomNode(): ActorHudDomNode {
  const root = document.createElement('div');
  root.className = 'pointer-events-none absolute select-none';
  root.style.textAlign = 'center';
  root.style.minWidth = '74px';
  root.style.willChange = 'transform';

  const emoteEl = document.createElement('div');
  emoteEl.style.cssText =
    'margin:0 auto 4px;display:none;padding:2px 8px;border-radius:6px;background:rgba(9,9,11,0.92);border:1px solid #fbbf24;color:#fef08a;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.65);';
  root.appendChild(emoteEl);

  const statusEl = document.createElement('div');
  statusEl.style.cssText =
    'display:none;font-size:9px;font-weight:700;color:#fbbf24;text-shadow:0 1px 2px #000;';
  root.appendChild(statusEl);

  const castWrapEl = document.createElement('div');
  castWrapEl.style.cssText =
    'display:none;margin:0 auto 2px;width:54px;height:4px;background:rgba(9,9,11,0.9);border-radius:2px;overflow:hidden;';
  const castFillEl = document.createElement('div');
  castFillEl.style.cssText = 'height:100%;width:0%;background:#fbbf24;';
  castWrapEl.appendChild(castFillEl);
  root.appendChild(castWrapEl);

  const nameEl = document.createElement('div');
  nameEl.style.cssText =
    'font-size:11px;font-weight:600;color:#f4f4f5;text-shadow:0 1px 3px rgba(0,0,0,0.95);white-space:nowrap;';
  const nameText = document.createTextNode('');
  nameEl.appendChild(nameText);

  const ultBadgeEl = document.createElement('span');
  ultBadgeEl.textContent = ' ULT';
  ultBadgeEl.style.cssText = 'display:none;color:#38bdf8;font-weight:800;margin-left:3px;';
  nameEl.appendChild(ultBadgeEl);

  const streakBadgeEl = document.createElement('span');
  streakBadgeEl.style.cssText = 'display:none;color:#fbbf24;margin-left:3px;';
  nameEl.appendChild(streakBadgeEl);
  root.appendChild(nameEl);

  const hpBarBg = document.createElement('div');
  hpBarBg.style.cssText =
    'height:6px;width:66px;margin:2px auto 0;background:rgba(9,9,11,0.88);border:1px solid rgba(255,255,255,0.22);border-radius:3px;overflow:hidden;';
  const hpFillEl = document.createElement('div');
  hpFillEl.style.cssText = 'height:100%;width:100%;background:#22c55e;';
  hpBarBg.appendChild(hpFillEl);
  root.appendChild(hpBarBg);

  const hpNumEl = document.createElement('div');
  hpNumEl.style.cssText = 'font-size:10px;font-family:monospace;color:#d4d4d8;text-shadow:0 1px 2px #000;';
  root.appendChild(hpNumEl);

  return {
    root,
    emoteEl,
    statusEl,
    castWrapEl,
    castFillEl,
    nameEl,
    nameText,
    ultBadgeEl,
    streakBadgeEl,
    hpFillEl,
    hpNumEl,
  };
}

function getMedalVisual(medal: MedalTier | null): {
  label: string;
  boxCls: string;
  textCls: string;
} {
  switch (medal) {
    case 'MVP':
      return { label: 'MVP', boxCls: 'border-amber-400 bg-amber-500/20 text-amber-300', textCls: 'text-amber-300' };
    case 'MVP_LOSS':
      return { label: 'LOSS MVP', boxCls: 'border-violet-400 bg-violet-500/20 text-violet-200', textCls: 'text-violet-300' };
    case 'GOLD':
      return { label: 'GOLD', boxCls: 'border-yellow-500/70 bg-yellow-500/15 text-yellow-300', textCls: 'text-yellow-300' };
    case 'SILVER':
      return { label: 'SILVER', boxCls: 'border-slate-400/70 bg-slate-400/15 text-slate-200', textCls: 'text-slate-200' };
    default:
      return { label: 'BRONZE', boxCls: 'border-orange-700/80 bg-orange-900/30 text-orange-300', textCls: 'text-orange-300' };
  }
}

export function ArenaViewport({
  playerId,
  isSpectator,
  pingMs,
  configs,
  roomState,
  registerSnapshotListener,
  onSendInput,
  onSendEmote,
  onPracticeAction,
  onSetSimSpeed,
  onTogglePause,
  onNextRound,
  onReturnLobby,
  onLeaveRoom,
}: ArenaViewportProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const fpsSpanRef = useRef<HTMLSpanElement>(null);
  const engineRef = useRef<ArenaEngine | null>(null);
  const sendInputRef = useRef(onSendInput);
  sendInputRef.current = onSendInput;
  const sendEmoteRef = useRef(onSendEmote);
  sendEmoteRef.current = onSendEmote;
  const configsRef = useRef(configs);
  configsRef.current = configs;
  const roomActorsRef = useRef(roomState.actorSnapshots);
  roomActorsRef.current = roomState.actorSnapshots;

  const [muted, setMuted] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(() => voiceOver.isEnabled());
  const [voiceVolume, setVoiceVolume] = useState(() => voiceOver.getVolume());
  const [musicEnabled, setMusicEnabled] = useState(() => battleMusic.isEnabled());
  const [musicVolume, setMusicVolume] = useState(() => battleMusic.getVolume());
  const [selectedVoice, setSelectedVoice] = useState(() => voiceOver.getSelectedVoiceName());
  const [showAudioMenu, setShowAudioMenu] = useState(false);
  const [quality, setQuality] = useState<GraphicsQuality>(() => {
    if (typeof window === 'undefined') return 'low';
    const mobile = window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 900;
    return mobile ? 'low' : 'medium';
  });
  const [touchEnabled, setTouchEnabled] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 900;
  });
  const [showScoreboard, setShowScoreboard] = useState(false);
  const [showEmoteBar, setShowEmoteBar] = useState(false);
  const [emoteCool, setEmoteCool] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [announcement, setAnnouncement] = useState<BannerNotice | null>(null);
  const [killFeed, setKillFeed] = useState<KillFeedItem[]>([]);
  const [autoDirector, setAutoDirector] = useState(true);
  const [followedId, setFollowedId] = useState<string | null>(null);
  const [practiceCollapsed, setPracticeCollapsed] = useState(false);
  const [moveKnob, setMoveKnob] = useState({ x: 0, y: 0, active: false });
  const [aimKnob, setAimKnob] = useState({ x: 0, y: 0, active: false });

  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moveStickRef = useRef({ active: false, originX: 0, originY: 0, dx: 0, dz: 0 });
  const aimStickRef = useRef({ active: false, originX: 0, originY: 0, dx: 0, dz: 0 });

  const triggerEmote = useCallback(
    (emoteId: EmoteId) => {
      if (emoteCool || isSpectator) return;
      sendEmoteRef.current(emoteId);
      setEmoteCool(true);
      setShowEmoteBar(false);
      setTimeout(() => setEmoteCool(false), 1800);
    },
    [emoteCool, isSpectator],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.code === 'Tab') {
        e.preventDefault();
        setShowScoreboard(true);
      } else if (isSpectator) {
        if (e.code === 'KeyF') {
          setAutoDirector((v) => {
            const next = !v;
            engineRef.current?.setAutoDirector(next);
            if (next) setFollowedId(null);
            return next;
          });
        } else if (e.key >= '1' && e.key <= '9') {
          const idx = Number(e.key) - 1;
          const target = roomActorsRef.current[idx];
          if (target) {
            setAutoDirector(false);
            setFollowedId(target.id);
            engineRef.current?.setSpectatorFollow(target.id);
          }
        } else if (e.key === '0') {
          const target = roomActorsRef.current[9];
          if (target) {
            setAutoDirector(false);
            setFollowedId(target.id);
            engineRef.current?.setSpectatorFollow(target.id);
          }
        }
      } else {
        if (e.code === 'KeyE') {
          setShowEmoteBar((v) => !v);
        } else if (e.key >= '1' && e.key <= '6') {
          const opt = EMOTE_OPTIONS[Number(e.key) - 1];
          if (opt) triggerEmote(opt.id);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        setShowScoreboard(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [triggerEmote, isSpectator]);

  useEffect(() => {
    if (!mountRef.current) return;

    const actorNodes = new Map<string, ActorHudDomNode>();
    const dmgNodes = new Map<string, HTMLDivElement>();
    let lastFpsShown = -1;

    const handleCombatNotice = (ev: CombatEventNotice) => {
      if (ev.kind === 'announcement' && ev.title) {
        if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
        setAnnouncement({
          id: ev.id,
          title: ev.title,
          subtext: ev.subtext ?? '',
          color: ev.color ?? '#fbbf24',
          tier: ev.tier ?? 'spree',
        });
        bannerTimerRef.current = setTimeout(() => setAnnouncement(null), 2600);
      } else if (ev.kind === 'kill') {
        const c = configsRef.current.characters;
        const killerHero = ev.killerHero ? c[ev.killerHero]?.name ?? ev.killerHero : 'Arena';
        const victimHero = ev.victimHero ? c[ev.victimHero]?.name ?? ev.victimHero : '';
        const item: KillFeedItem = {
          id: ev.id,
          killerName: ev.killerName ?? 'Arena',
          victimName: ev.victimName ?? 'Target',
          killerHero,
          victimHero,
          assists: ev.assistNames && ev.assistNames.length > 0 ? `+${ev.assistNames.join(', ')}` : '',
        };
        setKillFeed((prev) => [item, ...prev].slice(0, 4));
        setTimeout(() => setKillFeed((prev) => prev.filter((k) => k.id !== ev.id)), 5500);
      }
    };

    const handleProjection = (update: HudProjectionUpdate) => {
      const container = overlayRef.current;
      if (!container) return;

      // Update FPS text directly without React re-render
      if (typeof update.fps === 'number' && update.fps !== lastFpsShown && fpsSpanRef.current) {
        lastFpsShown = update.fps;
        fpsSpanRef.current.textContent = `${update.fps} FPS`;
        fpsSpanRef.current.style.color = update.fps >= 45 ? '#34d399' : update.fps >= 25 ? '#fbbf24' : '#fb7185';
      }

      // Persistent DOM node updates — ZERO innerHTML thrashing!
      const activeActors = new Set<string>();
      for (const a of update.actors) {
        activeActors.add(a.id);
        let node = actorNodes.get(a.id);
        if (!node) {
          node = createActorHudDomNode();
          container.appendChild(node.root);
          actorNodes.set(a.id, node);
        }

        node.root.style.transform = `translate3d(${a.screenX.toFixed(1)}px, ${a.screenY.toFixed(1)}px, 0) translate(-50%, -100%)`;

        if (a.activeEmote) {
          node.emoteEl.style.display = 'inline-block';
          if (node.emoteEl.textContent !== a.activeEmote.label) {
            node.emoteEl.textContent = a.activeEmote.label;
          }
        } else {
          node.emoteEl.style.display = 'none';
        }

        const statusStr = a.statuses
          .filter((s) => s !== 'none')
          .map((s) => s.toUpperCase())
          .slice(0, 2)
          .join(' · ');
        if (statusStr) {
          node.statusEl.style.display = 'block';
          if (node.statusEl.textContent !== statusStr) node.statusEl.textContent = statusStr;
        } else {
          node.statusEl.style.display = 'none';
        }

        if (a.castingSlot) {
          node.castWrapEl.style.display = 'block';
          node.castFillEl.style.width = `${Math.round(a.castingProgress * 100)}%`;
          node.castFillEl.style.background = a.castingSlot === 'ultimate' ? '#38bdf8' : '#fbbf24';
        } else {
          node.castWrapEl.style.display = 'none';
        }

        if (node.nameText.nodeValue !== a.name) node.nameText.nodeValue = a.name;
        node.ultBadgeEl.style.display = a.ultReady ? 'inline' : 'none';
        if (a.killStreak >= 3) {
          node.streakBadgeEl.style.display = 'inline';
          const sTxt = ` ${a.killStreak}x`;
          if (node.streakBadgeEl.textContent !== sTxt) node.streakBadgeEl.textContent = sTxt;
        } else {
          node.streakBadgeEl.style.display = 'none';
        }

        const hpPct = Math.max(0, Math.min(100, (a.hp / Math.max(1, a.maxHp)) * 100));
        node.hpFillEl.style.width = `${hpPct}%`;
        node.hpFillEl.style.background = a.isSelf
          ? '#22c55e'
          : a.team === 'B'
            ? '#f43f5e'
            : a.team === 'A'
              ? '#38bdf8'
              : '#f59e0b';
        const hpStr = String(Math.ceil(a.hp));
        if (node.hpNumEl.textContent !== hpStr) node.hpNumEl.textContent = hpStr;
      }

      for (const [id, node] of actorNodes.entries()) {
        if (!activeActors.has(id)) {
          node.root.remove();
          actorNodes.delete(id);
        }
      }

      const activeLabels = new Set<string>();
      for (const fl of update.floatingLabels) {
        activeLabels.add(fl.id);
        let el = dmgNodes.get(fl.id);
        if (!el) {
          el = document.createElement('div');
          el.className = 'pointer-events-none absolute font-mono-tabular text-sm font-bold select-none';
          el.style.textShadow = '0 2px 4px rgba(0,0,0,0.92)';
          el.style.willChange = 'transform, opacity';
          container.appendChild(el);
          dmgNodes.set(fl.id, el);
        }
        if (el.textContent !== fl.text) el.textContent = fl.text;
        el.style.color = fl.color;
        el.style.opacity = String(fl.alpha);
        el.style.transform = `translate3d(${fl.screenX.toFixed(1)}px, ${fl.screenY.toFixed(1)}px, 0) translate(-50%, -50%)`;
      }
      for (const [id, el] of dmgNodes.entries()) {
        if (!activeLabels.has(id)) {
          el.remove();
          dmgNodes.delete(id);
        }
      }
    };

    const engine = new ArenaEngine({
      container: mountRef.current,
      onSendInput: (inp) => sendInputRef.current(inp),
      onHudProjection: handleProjection,
      onCombatNotice: handleCombatNotice,
      onContextLostChange: setContextLost,
    });
    engineRef.current = engine;

    // Direct 30Hz WS snapshot feed bypassing React state!
    registerSnapshotListener((snap) => {
      engine.applyRoomSnapshot(snap);
    });

    return () => {
      registerSnapshotListener(null);
      if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
      engine.dispose();
      engineRef.current = null;
      actorNodes.forEach((n) => n.root.remove());
      dmgNodes.forEach((n) => n.remove());
    };
  }, [registerSnapshotListener]);

  useEffect(() => {
    engineRef.current?.setIdentityAndConfigs(playerId, configs);
  }, [playerId, configs]);

  useEffect(() => {
    engineRef.current?.setSpectatorMode(isSpectator);
  }, [isSpectator]);

  // Initial room snapshot push once on mount/room change — subsequent 30Hz updates bypass React via registerSnapshotListener!
  useEffect(() => {
    engineRef.current?.applyRoomSnapshot(roomState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomState.roomCode, roomState.phase, roomState.mapId]);

  const selfSnap = roomState.actorSnapshots.find((a) => a.id === playerId);
  const modeCfg = configs.modes[roomState.mode];
  const selfCharCfg = selfSnap ? configs.characters[selfSnap.character] : null;
  const isHost = roomState.hostId === playerId;
  const cs = roomState.customSettings;
  const ps = roomState.practiceSettings;
  const heroList = Object.values(configs.characters);

  const formatClock = (sec: number) => {
    if (roomState.mode === 'practice') return 'PRACTICE';
    const s = Math.ceil(sec);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r.toString().padStart(2, '0')}`;
  };

  useEffect(() => {
    if (roomState.phase === 'playing') {
      battleMusic.start();
    } else {
      battleMusic.stop();
    }
    return () => {
      battleMusic.stop();
    };
  }, [roomState.phase]);

  useEffect(() => {
    battleMusic.setIntense(roomState.mode !== 'practice' && roomState.timeLeftSec <= 30 && roomState.timeLeftSec > 0);
  }, [roomState.mode, roomState.timeLeftSec]);

  const toggleMute = () => {
    const next = !muted;
    soundEngine.muted = next;
    battleMusic.setEnabled(!next && musicEnabled);
    setMuted(next);
  };

  const toggleVoice = () => {
    setVoiceEnabled(voiceOver.toggle());
  };

  const cycleQuality = () => {
    const order: GraphicsQuality[] = ['low', 'medium', 'high'];
    const next = order[(order.indexOf(quality) + 1) % order.length];
    setQuality(next);
    engineRef.current?.setGraphicsQuality(next);
  };

  const syncTouch = () => {
    const mv = moveStickRef.current;
    const am = aimStickRef.current;
    engineRef.current?.setTouchControls(mv.dx, mv.dz, am.dx, am.dz, am.active, am.active);
  };

  const skillReady = selfSnap ? selfSnap.skillCooldown <= 0.01 : false;
  const spellMeta = getBattleSpellMeta(selfSnap?.battleSpell);
  const spellCd = selfSnap?.spellCooldown ?? 0;
  const spellMaxCd = selfSnap?.spellMaxCooldown ?? spellMeta.cooldownSec;
  const spellReady = spellCd <= 0.05;
  const ultReady = selfSnap ? selfSnap.ultCharge >= selfSnap.ultCost : false;
  const ultPct = selfSnap ? Math.min(100, (selfSnap.ultCharge / Math.max(1, selfSnap.ultCost)) * 100) : 0;

  const didSelfWin = (() => {
    if (!selfSnap || isSpectator) return null;
    if (roomState.phase === 'round_over') {
      return roomState.mode === 'chaos' ? roomState.roundWinner === selfSnap.id : roomState.roundWinner === selfSnap.team;
    }
    if (roomState.phase === 'match_over') {
      if (roomState.matchWinner === 'Draw') return null;
      if (roomState.mode === 'chaos') return roomState.matchWinner === selfSnap.name;
      return roomState.matchWinner === (selfSnap.team === 'A' ? 'Team A' : 'Team B');
    }
    return null;
  })();

  const sortedSummaryActors = [...roomState.actorSnapshots].sort(
    (a, b) => b.rating - a.rating || b.kills - a.kills || b.damageDealt - a.damageDealt,
  );
  const teamAActors = roomState.actorSnapshots.filter((a) => a.team === 'A');
  const teamBActors = roomState.actorSnapshots.filter((a) => a.team === 'B');

  const pingColor = pingMs <= 0 ? 'text-zinc-400' : pingMs < 60 ? 'text-emerald-400' : pingMs < 120 ? 'text-amber-400' : 'text-rose-400';

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-zinc-950 select-none">
      <div ref={mountRef} className="h-full w-full" />
      <div ref={overlayRef} className="pointer-events-none absolute inset-0 overflow-hidden" />

      {contextLost && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-zinc-950/95">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 px-6 py-4 text-center">
            <p className="font-display text-lg font-bold text-zinc-100">WebGL Context Paused</p>
            <p className="mt-1 text-sm text-zinc-400">Restoring graphics pipeline...</p>
          </div>
        </div>
      )}

      {/* Top-Left Performance Readout (FPS & Ping) */}
      <div className="absolute top-4 left-4 z-10 flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/92 px-3 py-1.5 font-mono-tabular text-xs">
        <span ref={fpsSpanRef} className="font-semibold text-emerald-400">
          60 FPS
        </span>
        <span className="text-zinc-700">|</span>
        <span className={`font-semibold ${pingColor}`}>{pingMs > 0 ? `${pingMs} ms` : '-- ms'}</span>
        {isSpectator && (
          <>
            <span className="text-zinc-700">|</span>
            <span className="inline-flex items-center gap-1 font-sans text-[11px] font-bold text-violet-300">
              <Eye className="h-3 w-3" />
              SPEC
            </span>
          </>
        )}
      </div>

      {/* Top-Center Match Header */}
      <div className="pointer-events-none absolute top-4 left-1/2 z-10 -translate-x-1/2">
        <div className="pointer-events-auto flex items-center gap-5 rounded-xl border border-zinc-800 bg-zinc-950/92 px-5 py-2.5 shadow-lg">
          <div className="text-xs text-zinc-400">
            <div className="font-semibold text-zinc-200">{modeCfg.name}</div>
            <div className="font-mono-tabular">
              {roomState.mode === 'duel'
                ? `Round ${roomState.roundNumber}/${roomState.totalRounds} · cfg ${roomState.configVersion}`
                : roomState.mode === 'attack_defend'
                  ? `Half ${roomState.halfNumber}/2 · Atk ${roomState.attackingTeam} · cfg ${roomState.configVersion}`
                  : `cfg ${roomState.configVersion}`}
            </div>
          </div>

          <div className="h-7 w-px bg-zinc-800" />

          {roomState.mode === 'duel' && (
            <div className="flex items-center gap-3 font-mono-tabular text-base font-bold">
              <span className="text-sky-400">A {roomState.roundScores.A}</span>
              <span className="text-zinc-600">:</span>
              <span className="text-rose-400">{roomState.roundScores.B} B</span>
            </div>
          )}

          {(roomState.mode === 'team_match' || roomState.mode === 'custom') && (
            <div className="flex items-center gap-3 font-mono-tabular text-base font-bold">
              <span className="text-sky-400">A {roomState.kills.A}</span>
              <span className="text-xs text-zinc-500">
                / {roomState.mode === 'custom' ? cs?.targetKills ?? 15 : modeCfg.targetKills}
              </span>
              <span className="text-rose-400">{roomState.kills.B} B</span>
            </div>
          )}

          {roomState.mode === 'attack_defend' && (
            <div className="flex items-center gap-3 font-mono-tabular text-sm font-semibold">
              <span className="text-sky-400">A {roomState.captureProgress.A.toFixed(1)}s</span>
              <span className="text-zinc-500">/ {modeCfg.targetCaptureSec}s</span>
              <span className="text-rose-400">B {roomState.captureProgress.B.toFixed(1)}s</span>
            </div>
          )}

          {roomState.mode === 'chaos' && (
            <div className="text-xs">
              <span className="font-semibold text-amber-400">
                {MODIFIER_LABELS[roomState.activeModifier]}
              </span>
              <span className="ml-2 font-mono-tabular text-zinc-400">
                Next {Math.ceil(roomState.nextModifierInSec)}s
              </span>
            </div>
          )}

          {roomState.mode === 'practice' && ps && (
            <div className="flex items-center gap-3 font-mono-tabular text-xs">
              <span className="text-emerald-400">DPS {ps.dps}</span>
              <span className="text-zinc-400">Total {Math.round(ps.totalDamage)}</span>
            </div>
          )}

          <div className="h-7 w-px bg-zinc-800" />

          <div className="font-mono-tabular text-xl font-bold text-zinc-100">
            {cs?.paused ? 'PAUSED' : formatClock(roomState.timeLeftSec)}
          </div>
        </div>
      </div>

      {/* ML-Style Killstreak Announcement Banner */}
      {announcement && roomState.phase === 'playing' && (
        <div className="pointer-events-none absolute top-22 left-1/2 z-20 -translate-x-1/2">
          <div
            className="rounded-xl border bg-zinc-950/92 px-7 py-2.5 text-center shadow-2xl"
            style={{ borderColor: announcement.color }}
          >
            <div
              className="font-display text-2xl font-extrabold tracking-wider"
              style={{ color: announcement.color }}
            >
              {announcement.title}
            </div>
            {announcement.subtext && (
              <div className="mt-0.5 text-xs font-medium text-zinc-200">{announcement.subtext}</div>
            )}
          </div>
        </div>
      )}

      {/* Top-Right Utility Controls + Kill Feed */}
      <div className="absolute top-4 right-4 z-10 flex flex-col items-end gap-2">
        <div className="flex items-center gap-1.5">
          <button
            onClick={cycleQuality}
            title="Cycle Graphics Quality (Low / Med / High)"
            className="rounded-lg border border-zinc-800 bg-zinc-950/90 px-2.5 py-2 font-mono-tabular text-[11px] font-semibold uppercase text-zinc-300 transition-colors hover:bg-zinc-900"
          >
            {quality}
          </button>
          <button
            onClick={toggleVoice}
            title={voiceEnabled ? 'Disable Voice-Over Announcer' : 'Enable Voice-Over Announcer'}
            className={`rounded-lg border px-2.5 py-2 transition-colors ${
              voiceEnabled
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                : 'border-zinc-800 bg-zinc-950/90 text-zinc-500 hover:bg-zinc-900'
            }`}
          >
            {voiceEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          </button>
          {!isSpectator && (
            <button
              onClick={() => setTouchEnabled((v) => !v)}
              title="Toggle Touch Joysticks"
              className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                touchEnabled
                  ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                  : 'border-zinc-800 bg-zinc-950/90 text-zinc-300 hover:bg-zinc-900'
              }`}
            >
              <Smartphone className="h-4 w-4" />
            </button>
          )}
          <button
            onClick={() => setShowAudioMenu((v) => !v)}
            title="Announcer & Audio Settings"
            className={`rounded-lg border px-2.5 py-2 transition-colors ${
              showAudioMenu
                ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                : 'border-zinc-800 bg-zinc-950/90 text-zinc-300 hover:bg-zinc-900'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
          <button
            onClick={toggleMute}
            title={muted ? 'Unmute Audio' : 'Mute Audio'}
            className="rounded-lg border border-zinc-800 bg-zinc-950/90 px-2.5 py-2 text-zinc-300 transition-colors hover:bg-zinc-900"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            onClick={onLeaveRoom}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950/90 px-3 py-2 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-900"
          >
            <LogOut className="h-3.5 w-3.5" />
            Exit
          </button>
        </div>

        {/* Epic Announcer Settings Popover */}
        {showAudioMenu && (
          <div className="w-64 rounded-xl border border-zinc-800 bg-zinc-950/96 p-3.5 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-zinc-100">Epic Announcer Audio</span>
              <span className="font-mono-tabular text-amber-300">{Math.round(voiceVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={voiceVolume}
              onChange={(e) => {
                const v = Number(e.target.value);
                setVoiceVolume(v);
                voiceOver.setVolume(v);
              }}
              className="mt-2 w-full accent-amber-500"
            />
            <label className="mt-3 block text-[11px] text-zinc-400">Announcer Voice</label>
            <select
              value={selectedVoice}
              onChange={(e) => {
                setSelectedVoice(e.target.value);
                voiceOver.setVoiceByName(e.target.value);
              }}
              className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-[11px] text-zinc-100 outline-none"
            >
              {voiceOver.getAvailableVoices().length === 0 ? (
                <option value="">Default System Voice</option>
              ) : (
                voiceOver.getAvailableVoices().slice(0, 12).map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name} ({v.lang})
                  </option>
                ))
              )}
            </select>
            <button
              onClick={() => voiceOver.testEpicVoice()}
              className="mt-3 w-full rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-zinc-950 transition-colors hover:bg-amber-400"
            >
              Test Epic Voice
            </button>

            <div className="mt-3 border-t border-zinc-800 pt-3">
              <div className="flex items-center justify-between">
                <button
                  onClick={() => {
                    const next = !musicEnabled;
                    setMusicEnabled(next);
                    battleMusic.setEnabled(next && !muted);
                  }}
                  className="font-semibold text-zinc-200 hover:text-amber-300"
                >
                  Battle Music: {musicEnabled ? 'ON' : 'OFF'}
                </button>
                <span className="font-mono-tabular text-zinc-400">{Math.round(musicVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={0.8}
                step={0.04}
                value={musicVolume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setMusicVolume(v);
                  battleMusic.setVolume(v);
                }}
                className="mt-1.5 w-full accent-amber-500"
              />
            </div>
          </div>
        )}

        {/* Kill Feed */}
        {killFeed.length > 0 && roomState.phase === 'playing' && (
          <div className="pointer-events-none mt-1 flex flex-col items-end gap-1.5">
            {killFeed.map((kf) => (
              <div
                key={kf.id}
                className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/88 px-3 py-1.5 text-xs shadow-md"
              >
                <span className="font-semibold text-sky-300">
                  {kf.killerName} <span className="text-zinc-500">({kf.killerHero})</span>
                </span>
                <Swords className="h-3.5 w-3.5 text-rose-400" />
                <span className="font-semibold text-rose-300">
                  {kf.victimName} <span className="text-zinc-500">({kf.victimHero})</span>
                </span>
                {kf.assists && <span className="text-[11px] text-zinc-400">{kf.assists}</span>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Practice Mode Floating Tool Panel */}
      {roomState.mode === 'practice' && ps && roomState.phase === 'playing' && (
        <div className="absolute top-16 left-4 z-20 w-56 rounded-xl border border-emerald-500/40 bg-zinc-950/92 p-3 shadow-xl">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300">
              <Target className="h-3.5 w-3.5" />
              Practice Tool
            </span>
            <button
              onClick={() => setPracticeCollapsed((v) => !v)}
              className="text-[11px] text-zinc-400 hover:text-zinc-100"
            >
              {practiceCollapsed ? 'Show' : 'Hide'}
            </button>
          </div>
          {!practiceCollapsed && (
            <div className="mt-2.5 space-y-2 text-xs">
              <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-zinc-900 p-2 font-mono-tabular">
                <div>
                  <div className="text-[10px] text-zinc-500">DPS (3s)</div>
                  <div className="font-bold text-emerald-400">{ps.dps}</div>
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500">Total Dmg</div>
                  <div className="font-bold text-zinc-100">{Math.round(ps.totalDamage)}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => onPracticeAction({ kind: 'full_heal' })}
                  className="inline-flex items-center justify-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-medium text-emerald-300 hover:bg-zinc-800"
                >
                  <Heart className="h-3 w-3" />
                  Heal
                </button>
                <button
                  onClick={() => onPracticeAction({ kind: 'fill_ult' })}
                  className="inline-flex items-center justify-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-medium text-cyan-300 hover:bg-zinc-800"
                >
                  <Flame className="h-3 w-3" />
                  Full Ult
                </button>
              </div>

              <button
                onClick={() => onPracticeAction({ kind: 'toggle_zero_cd' })}
                className={`w-full rounded border px-2.5 py-1.5 text-left font-medium transition-colors ${
                  ps.zeroCooldown
                    ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                Zero Cooldown: {ps.zeroCooldown ? 'ON' : 'OFF'}
              </button>
              <button
                onClick={() => onPracticeAction({ kind: 'toggle_inf_ammo' })}
                className={`w-full rounded border px-2.5 py-1.5 text-left font-medium transition-colors ${
                  ps.infiniteAmmo
                    ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                Infinite Ammo: {ps.infiniteAmmo ? 'ON' : 'OFF'}
              </button>
              <button
                onClick={() => onPracticeAction({ kind: 'toggle_dummy_attack' })}
                className={`w-full rounded border px-2.5 py-1.5 text-left font-medium transition-colors ${
                  ps.enemyActive
                    ? 'border-rose-500 bg-rose-500/20 text-rose-200'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                Dummy Combat AI: {ps.enemyActive ? 'ACTIVE' : 'IDLE'}
              </button>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => onPracticeAction({ kind: 'spawn_dummy' })}
                  disabled={ps.dummyCount >= 3}
                  className="inline-flex items-center justify-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                >
                  <Plus className="h-3 w-3" />
                  Dummy ({ps.dummyCount})
                </button>
                <button
                  onClick={() => onPracticeAction({ kind: 'reset_dps' })}
                  className="inline-flex items-center justify-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-medium text-zinc-300 hover:bg-zinc-800"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset DPS
                </button>
              </div>

              <div className="border-t border-zinc-800 pt-2">
                <label className="block text-[10px] text-zinc-400">Switch Hero Live</label>
                <select
                  value={selfSnap?.character ?? 'garo'}
                  onChange={(e) => onPracticeAction({ kind: 'switch_hero', character: e.target.value as CharacterId })}
                  className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-zinc-100 outline-none"
                >
                  {heroList.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} ({h.role})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Spectator Director Side Rosters & Controls */}
      {isSpectator && roomState.phase === 'playing' && (
        <>
          <div className="absolute top-16 left-4 z-10 w-44 space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-sky-400">Team A</div>
            {teamAActors.map((a, i) => {
              const hpPct = Math.max(0, Math.min(100, (a.hp / Math.max(1, a.maxHp)) * 100));
              const active = followedId === a.id && !autoDirector;
              return (
                <button
                  key={a.id}
                  onClick={() => {
                    setAutoDirector(false);
                    setFollowedId(a.id);
                    engineRef.current?.setSpectatorFollow(a.id);
                  }}
                  className={`w-full rounded-lg border p-2 text-left transition-colors ${
                    active ? 'border-amber-400 bg-zinc-900' : 'border-zinc-800 bg-zinc-950/88 hover:border-sky-500/60'
                  } ${!a.alive ? 'opacity-45' : ''}`}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="truncate font-semibold text-zinc-100">
                      [{i + 1}] {configs.characters[a.character]?.name}
                    </span>
                    <span className="font-mono-tabular text-zinc-400">
                      {a.kills}/{a.deaths}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-800">
                    <div className="h-full bg-sky-400" style={{ width: `${hpPct}%` }} />
                  </div>
                </button>
              );
            })}
          </div>

          <div className="absolute top-28 right-4 z-10 w-44 space-y-1.5">
            <div className="text-right text-[10px] font-bold uppercase tracking-wider text-rose-400">Team B</div>
            {teamBActors.map((a, i) => {
              const hpPct = Math.max(0, Math.min(100, (a.hp / Math.max(1, a.maxHp)) * 100));
              const active = followedId === a.id && !autoDirector;
              return (
                <button
                  key={a.id}
                  onClick={() => {
                    setAutoDirector(false);
                    setFollowedId(a.id);
                    engineRef.current?.setSpectatorFollow(a.id);
                  }}
                  className={`w-full rounded-lg border p-2 text-left transition-colors ${
                    active ? 'border-amber-400 bg-zinc-900' : 'border-zinc-800 bg-zinc-950/88 hover:border-rose-500/60'
                  } ${!a.alive ? 'opacity-45' : ''}`}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="truncate font-semibold text-zinc-100">
                      [{teamAActors.length + i + 1}] {configs.characters[a.character]?.name}
                    </span>
                    <span className="font-mono-tabular text-zinc-400">
                      {a.kills}/{a.deaths}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-800">
                    <div className="h-full bg-rose-400" style={{ width: `${hpPct}%` }} />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Bottom Director Control Bar */}
          <div className="absolute bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950/94 px-4 py-2.5 shadow-xl">
            <button
              onClick={() => {
                const next = !autoDirector;
                setAutoDirector(next);
                engineRef.current?.setAutoDirector(next);
                if (next) setFollowedId(null);
              }}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                autoDirector
                  ? 'border-violet-400 bg-violet-500/20 text-violet-200'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              Auto-Director (F): {autoDirector ? 'ON' : 'OFF'}
            </button>

            {isHost && roomState.mode === 'custom' && cs && (
              <>
                <div className="h-6 w-px bg-zinc-800" />
                <button
                  onClick={onTogglePause}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
                >
                  {cs.paused ? <Play className="h-3.5 w-3.5 text-emerald-400" /> : <Pause className="h-3.5 w-3.5 text-amber-400" />}
                  {cs.paused ? 'Resume' : 'Pause'}
                </button>
                <div className="flex items-center gap-1">
                  {([1, 1.5, 2] as const).map((spd) => (
                    <button
                      key={spd}
                      onClick={() => onSetSimSpeed(spd)}
                      className={`rounded px-2 py-1 font-mono-tabular text-xs font-bold ${
                        cs.simSpeed === spd
                          ? 'bg-amber-500 text-zinc-950'
                          : 'bg-zinc-900 text-zinc-400 hover:text-zinc-100'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </>
            )}

            <div className="hidden text-[11px] text-zinc-500 sm:block">
              Click Hero / 1-9 · WASD Free Cam · Scroll Zoom
            </div>
          </div>
        </>
      )}

      {selfSnap && !selfSnap.alive && !isSpectator && roomState.phase === 'playing' && (
        <div className="pointer-events-none absolute top-36 left-1/2 z-10 -translate-x-1/2 rounded-lg border border-rose-500/40 bg-zinc-950/90 px-4 py-2 text-center">
          <div className="text-xs font-medium text-rose-300">
            {selfSnap.respawnTimer > 0
              ? `Respawning in ${selfSnap.respawnTimer.toFixed(1)}s`
              : 'Eliminated — Waiting for round end'}
          </div>
        </div>
      )}

      {/* Emote Quick Bar (Players Only) */}
      {!isSpectator && roomState.phase === 'playing' && (
        <div className="absolute bottom-5 left-5 z-20 flex flex-col items-start gap-2">
          {showEmoteBar && (
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950/95 p-2 shadow-xl">
              {EMOTE_OPTIONS.map((em) => (
                <button
                  key={em.id}
                  onClick={() => triggerEmote(em.id)}
                  disabled={emoteCool}
                  className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-100 transition-colors hover:border-amber-500 disabled:opacity-50"
                >
                  <span style={{ color: em.color }}>{em.label}</span>
                  <span className="font-mono-tabular text-[10px] text-zinc-500">[{em.key}]</span>
                </button>
              ))}
            </div>
          )}
          <button
            onClick={() => setShowEmoteBar((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
              showEmoteBar
                ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                : 'border-zinc-800 bg-zinc-950/90 text-zinc-200 hover:bg-zinc-900'
            }`}
          >
            <Smile className="h-4 w-4 text-amber-400" />
            Emote (E / 1-6)
          </button>
        </div>
      )}

      {/* Bottom-Center Player Combat HUD (Compact on Mobile Touch View) */}
      {!isSpectator && selfSnap && selfCharCfg && !touchEnabled && (
        <div className="pointer-events-none absolute bottom-5 left-1/2 z-10 -translate-x-1/2">
          <div className="pointer-events-auto flex items-center gap-4 rounded-xl border border-zinc-800 bg-zinc-950/95 px-5 py-3 shadow-xl">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-400">
                <span className="text-zinc-100">{selfCharCfg.name}</span>
                <span className="font-mono-tabular">
                  {selfSnap.kills}/{selfSnap.deaths}/{selfSnap.assists}
                </span>
                <span className="font-mono-tabular text-amber-300">
                  Score {selfSnap.rating.toFixed(1)}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <div className="h-2.5 w-28 overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-75"
                    style={{ width: `${(selfSnap.hp / Math.max(1, selfSnap.maxHp)) * 100}%` }}
                  />
                </div>
                <span className="font-mono-tabular text-xs font-semibold text-zinc-200">
                  {Math.ceil(selfSnap.hp)}/{selfSnap.maxHp}
                </span>
              </div>
            </div>

            <div className="h-9 w-px bg-zinc-800" />

            <div>
              <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
                <span>{selfCharCfg.attack.name}</span>
                {selfSnap.chargeRatio > 0 && (
                  <span className="font-mono-tabular text-sky-300">
                    {Math.round(selfSnap.chargeRatio * 100)}%
                  </span>
                )}
              </div>
              <div className="mt-1 flex items-center gap-1">
                {Array.from({ length: selfSnap.maxAmmo }).map((_, i) => {
                  const filled = i < selfSnap.ammo;
                  const reloading = i === selfSnap.ammo;
                  const widthPct = filled ? 100 : reloading ? selfSnap.reloadProgress * 100 : 0;
                  const wCls = selfSnap.maxAmmo > 4 ? 'w-4' : 'w-7';
                  return (
                    <div key={i} className={`h-2.5 ${wCls} overflow-hidden rounded-sm bg-zinc-800`}>
                      <div
                        className={`h-full ${filled ? 'bg-amber-400' : 'bg-amber-600/60'}`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="h-9 w-px bg-zinc-800" />

            <div className="flex items-center gap-2.5">
              <div
                className={`relative flex h-10 w-10 items-center justify-center rounded-lg border ${
                  skillReady
                    ? 'border-amber-400 bg-amber-500/15 text-amber-300'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-500'
                }`}
              >
                <Zap className="h-4 w-4" />
                {!skillReady && (
                  <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-zinc-950/80 font-mono-tabular text-xs font-bold text-zinc-200">
                    {selfSnap.skillCooldown.toFixed(1)}
                  </span>
                )}
              </div>
              <div>
                <div className="text-xs font-semibold text-zinc-200 whitespace-nowrap">
                  {selfCharCfg.skill.name}
                </div>
                <div className="font-mono-tabular text-[11px] text-zinc-400">
                  Q / RMB · {skillReady ? 'Ready' : `${selfSnap.skillCooldown.toFixed(1)}s`}
                </div>
              </div>
            </div>

            <div className="h-9 w-px bg-zinc-800" />

            <div className="flex items-center gap-2.5">
              <div
                className={`relative flex h-10 w-10 items-center justify-center rounded-lg border ${
                  spellReady
                    ? 'border-zinc-500 bg-zinc-900 text-zinc-100'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-500'
                }`}
                style={{ borderColor: spellReady ? spellMeta.color : undefined }}
              >
                <span className="text-[11px] font-bold" style={{ color: spellReady ? spellMeta.color : undefined }}>
                  {spellMeta.name.slice(0, 2).toUpperCase()}
                </span>
                {!spellReady && (
                  <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-zinc-950/85 font-mono-tabular text-xs font-bold text-zinc-200">
                    {Math.ceil(spellCd)}
                  </span>
                )}
              </div>
              <div>
                <div className="text-xs font-semibold text-zinc-200 whitespace-nowrap">
                  {spellMeta.name}
                </div>
                <div className="font-mono-tabular text-[11px] text-zinc-400">
                  F · {spellReady ? 'Ready' : `${Math.ceil(spellCd)}s`}
                </div>
              </div>
            </div>

            <div className="h-9 w-px bg-zinc-800" />

            <div className="flex items-center gap-2.5">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-lg border ${
                  ultReady
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-500'
                }`}
              >
                <Flame className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-zinc-200 whitespace-nowrap">
                    {selfCharCfg.ultimate.name}
                  </span>
                  <span className="font-mono-tabular text-zinc-300">
                    {ultReady ? 'SPACE' : `${Math.round(ultPct)}%`}
                  </span>
                </div>
                <div className="mt-1 h-2 w-28 overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className={`h-full transition-all duration-100 ${
                      ultReady ? 'bg-cyan-400' : 'bg-cyan-700'
                    }`}
                    style={{ width: `${ultPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile / Touch MOBA Controls — Visual Attack, Skill (CD Ring) & Ultimate (Charge Ring) */}
      {!isSpectator && touchEnabled && roomState.phase === 'playing' && selfSnap && selfCharCfg && (
        <>
          {/* Compact Top-Center/Bottom-Top Mobile HP & KDA Strip */}
          <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-zinc-800/90 bg-zinc-950/88 px-3.5 py-1.5 text-[11px] shadow-lg">
            <span className="font-semibold text-zinc-100">{selfCharCfg.name}</span>
            <div className="h-2 w-20 overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full bg-emerald-500 transition-all duration-75"
                style={{ width: `${(selfSnap.hp / Math.max(1, selfSnap.maxHp)) * 100}%` }}
              />
            </div>
            <span className="font-mono-tabular font-bold text-emerald-400">
              {Math.ceil(selfSnap.hp)}
            </span>
            <span className="font-mono-tabular text-zinc-400">
              {selfSnap.kills}/{selfSnap.deaths}/{selfSnap.assists}
            </span>
          </div>

          {/* Left Virtual Movement Joystick with Draggable Thumb Knob */}
          <div
            className="absolute bottom-8 left-6 z-20 flex h-32 w-32 touch-none items-center justify-center rounded-full border-2 border-zinc-600/70 bg-zinc-950/55 shadow-xl"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              moveStickRef.current.active = true;
              moveStickRef.current.originX = e.clientX;
              moveStickRef.current.originY = e.clientY;
              setMoveKnob({ x: 0, y: 0, active: true });
            }}
            onPointerMove={(e) => {
              if (!moveStickRef.current.active) return;
              const rawX = e.clientX - moveStickRef.current.originX;
              const rawY = e.clientY - moveStickRef.current.originY;
              const dist = Math.hypot(rawX, rawY);
              const maxR = 42;
              const cx = dist > maxR ? (rawX / dist) * maxR : rawX;
              const cy = dist > maxR ? (rawY / dist) * maxR : rawY;
              moveStickRef.current.dx = cx / maxR;
              moveStickRef.current.dz = cy / maxR;
              setMoveKnob({ x: cx, y: cy, active: true });
              syncTouch();
            }}
            onPointerUp={() => {
              moveStickRef.current = { active: false, originX: 0, originY: 0, dx: 0, dz: 0 };
              setMoveKnob({ x: 0, y: 0, active: false });
              syncTouch();
            }}
            onPointerCancel={() => {
              moveStickRef.current = { active: false, originX: 0, originY: 0, dx: 0, dz: 0 };
              setMoveKnob({ x: 0, y: 0, active: false });
              syncTouch();
            }}
          >
            <div className="pointer-events-none h-20 w-20 rounded-full border border-dashed border-zinc-700/80" />
            <div
              className={`pointer-events-none absolute h-12 w-12 rounded-full border-2 shadow-lg transition-colors ${
                moveKnob.active
                  ? 'border-amber-300 bg-amber-500/80'
                  : 'border-zinc-400/70 bg-zinc-700/80'
              }`}
              style={{ transform: `translate(${moveKnob.x}px, ${moveKnob.y}px)` }}
            />
          </div>

          {/* Right Ergonomic MOBA Arc Controls: Attack + Skill + Spell + Ultimate */}
          <div className="pointer-events-none absolute right-5 bottom-6 z-20 h-52 w-56">
            {/* BATTLE SPELL BUTTON (Top-Left Arc) */}
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                engineRef.current?.triggerTouchSpell();
              }}
              className="pointer-events-auto absolute top-3 left-0 flex h-12 w-12 touch-none flex-col items-center justify-center rounded-full border-2 bg-zinc-950/90 shadow-xl transition-transform active:scale-90"
              style={{ borderColor: spellReady ? spellMeta.color : '#3f3f46' }}
            >
              <span className="text-[9px] font-bold leading-none" style={{ color: spellReady ? spellMeta.color : '#71717a' }}>
                {spellReady ? spellMeta.name.slice(0, 3).toUpperCase() : `${Math.ceil(spellCd)}`}
              </span>
              <svg className="pointer-events-none absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 48 48">
                <circle
                  cx="24"
                  cy="24"
                  r="21"
                  fill="none"
                  stroke={spellMeta.color}
                  strokeOpacity={spellReady ? 0.8 : 0.35}
                  strokeWidth="2.5"
                  strokeDasharray={131.9}
                  strokeDashoffset={131.9 * (spellReady ? 0 : Math.min(1, spellCd / Math.max(1, spellMaxCd)))}
                />
              </svg>
            </button>

            {/* ULTIMATE BUTTON (Upper Arc) */}
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                engineRef.current?.triggerTouchUlt();
              }}
              className={`pointer-events-auto absolute top-0 right-12 flex h-[72px] w-[72px] touch-none flex-col items-center justify-center rounded-full border-2 shadow-2xl transition-transform active:scale-90 ${
                ultReady
                  ? 'border-cyan-300 bg-cyan-950/90 text-cyan-200 ring-4 ring-cyan-400/40'
                  : 'border-zinc-700 bg-zinc-950/85 text-zinc-400'
              }`}
            >
              <svg className="pointer-events-none absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 72 72">
                <circle cx="36" cy="36" r="31" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="4" />
                <circle
                  cx="36"
                  cy="36"
                  r="31"
                  fill="none"
                  stroke={ultReady ? '#22d3ee' : '#0891b2'}
                  strokeWidth="4"
                  strokeDasharray={194.8}
                  strokeDashoffset={194.8 * (1 - ultPct / 100)}
                  strokeLinecap="round"
                />
              </svg>
              <Flame className={`h-5 w-5 ${ultReady ? 'text-cyan-300' : 'text-zinc-500'}`} />
              <span className="mt-0.5 text-[10px] font-extrabold leading-none">
                {ultReady ? 'ULT' : `${Math.round(ultPct)}%`}
              </span>
              <span className="max-w-[54px] truncate text-[8px] font-medium opacity-75">
                {selfCharCfg.ultimate.name}
              </span>
            </button>

            {/* SKILL BUTTON (Left Arc) */}
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                engineRef.current?.triggerTouchSkill();
              }}
              className={`pointer-events-auto absolute bottom-14 left-0 flex h-[68px] w-[68px] touch-none flex-col items-center justify-center rounded-full border-2 shadow-2xl transition-transform active:scale-90 ${
                skillReady
                  ? 'border-amber-300 bg-amber-950/90 text-amber-200 ring-2 ring-amber-400/35'
                  : 'border-zinc-700 bg-zinc-950/88 text-zinc-400'
              }`}
            >
              {(() => {
                const maxCd = Math.max(0.1, selfCharCfg.skill.cooldown || 8);
                const frac = skillReady ? 1 : Math.max(0, 1 - selfSnap.skillCooldown / maxCd);
                return (
                  <svg className="pointer-events-none absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 68 68">
                    <circle cx="34" cy="34" r="29" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="4" />
                    <circle
                      cx="34"
                      cy="34"
                      r="29"
                      fill="none"
                      stroke={skillReady ? '#fbbf24' : '#78350f'}
                      strokeWidth="4"
                      strokeDasharray={182.2}
                      strokeDashoffset={182.2 * (1 - frac)}
                      strokeLinecap="round"
                    />
                  </svg>
                );
              })()}
              <Zap className={`h-5 w-5 ${skillReady ? 'text-amber-300' : 'text-zinc-500'}`} />
              <span className="mt-0.5 font-mono-tabular text-[10px] font-extrabold leading-none">
                {skillReady ? 'SKILL' : `${selfSnap.skillCooldown.toFixed(1)}s`}
              </span>
              <span className="max-w-[50px] truncate text-[8px] font-medium opacity-75">
                {selfCharCfg.skill.name}
              </span>
            </button>

            {/* PRIMARY ATTACK / AIM JOYSTICK (Bottom Right) */}
            <div
              className={`pointer-events-auto absolute right-0 bottom-0 flex h-24 w-24 touch-none flex-col items-center justify-center rounded-full border-2 shadow-2xl transition-colors ${
                aimKnob.active
                  ? 'border-amber-300 bg-amber-500/35'
                  : 'border-amber-500/80 bg-zinc-950/75'
              }`}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                aimStickRef.current.active = true;
                aimStickRef.current.originX = e.clientX;
                aimStickRef.current.originY = e.clientY;
                setAimKnob({ x: 0, y: 0, active: true });
                syncTouch();
              }}
              onPointerMove={(e) => {
                if (!aimStickRef.current.active) return;
                const rawX = e.clientX - aimStickRef.current.originX;
                const rawY = e.clientY - aimStickRef.current.originY;
                const dist = Math.hypot(rawX, rawY);
                const maxR = 32;
                const cx = dist > maxR ? (rawX / dist) * maxR : rawX;
                const cy = dist > maxR ? (rawY / dist) * maxR : rawY;
                aimStickRef.current.dx = cx / maxR;
                aimStickRef.current.dz = cy / maxR;
                setAimKnob({ x: cx, y: cy, active: true });
                syncTouch();
              }}
              onPointerUp={() => {
                aimStickRef.current = { active: false, originX: 0, originY: 0, dx: 0, dz: 0 };
                setAimKnob({ x: 0, y: 0, active: false });
                syncTouch();
              }}
              onPointerCancel={() => {
                aimStickRef.current = { active: false, originX: 0, originY: 0, dx: 0, dz: 0 };
                setAimKnob({ x: 0, y: 0, active: false });
                syncTouch();
              }}
            >
              <div
                className="pointer-events-none flex h-16 w-16 flex-col items-center justify-center rounded-full bg-amber-500/85 text-zinc-950 shadow-inner"
                style={{ transform: `translate(${aimKnob.x}px, ${aimKnob.y}px)` }}
              >
                <Crosshair className="h-6 w-6" />
                <span className="mt-0.5 text-[9px] font-extrabold leading-none">
                  {selfSnap.ammo}/{selfSnap.maxAmmo}
                </span>
              </div>
              <div className="pointer-events-none mt-1 flex gap-0.5">
                {Array.from({ length: Math.min(6, selfSnap.maxAmmo) }).map((_, i) => (
                  <span
                    key={i}
                    className={`h-1 w-2.5 rounded-full ${
                      i < selfSnap.ammo ? 'bg-amber-300' : 'bg-zinc-700'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Tab Live Scoreboard */}
      {showScoreboard && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-zinc-950/75">
          <div className="w-full max-w-3xl rounded-xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h2 className="font-display text-lg font-bold text-zinc-100">Live Match Scoreboard</h2>
              <span className="font-mono-tabular text-xs text-zinc-400">Config {roomState.configVersion}</span>
            </div>
            <table className="mt-4 w-full text-left text-sm">
              <thead className="text-xs text-zinc-400">
                <tr>
                  <th className="py-2">Player</th>
                  <th className="py-2">Team</th>
                  <th className="py-2">Hero</th>
                  <th className="py-2 text-right">K / D / A</th>
                  <th className="py-2 text-right">Damage</th>
                  <th className="py-2 text-right">Heal</th>
                  <th className="py-2 text-right">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800 font-mono-tabular text-xs">
                {sortedSummaryActors.map((a) => (
                  <tr key={a.id} className={a.id === playerId ? 'text-amber-300' : 'text-zinc-200'}>
                    <td className="py-2 font-sans text-sm font-medium">{a.name}</td>
                    <td className="py-2">{a.team}</td>
                    <td className="py-2 font-sans">{configs.characters[a.character]?.name}</td>
                    <td className="py-2 text-right">
                      {a.kills} / {a.deaths} / {a.assists}
                    </td>
                    <td className="py-2 text-right">{a.damageDealt}</td>
                    <td className="py-2 text-right text-emerald-400">{a.healingDone}</td>
                    <td className="py-2 text-right font-bold text-amber-300">{a.rating.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Post-Match Medal & MVP Scoring Modal */}
      {(roomState.phase === 'round_over' || roomState.phase === 'match_over') && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-zinc-950/88 px-4">
          <div className="w-full max-w-3xl rounded-xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-zinc-800 pb-4">
              <div>
                <div className="text-xs font-mono-tabular text-zinc-400">
                  {roomState.phase === 'round_over' ? 'Round Complete' : 'Match Complete'} · {roomState.roundEndReason}
                </div>
                <h2
                  className={`mt-1 font-display text-3xl font-extrabold tracking-tight ${
                    didSelfWin === true
                      ? 'text-amber-400'
                      : didSelfWin === false
                        ? 'text-rose-400'
                        : 'text-zinc-100'
                  }`}
                >
                  {didSelfWin === true
                    ? 'VICTORY'
                    : didSelfWin === false
                      ? 'DEFEAT'
                      : roomState.phase === 'match_over'
                        ? `Winner: ${roomState.matchWinner ?? 'Draw'}`
                        : `Round Winner: ${roomState.roundWinner}`}
                </h2>
              </div>
              <div className="text-right font-mono-tabular text-xs text-zinc-400">
                <div>
                  Winner:{' '}
                  <span className="font-semibold text-zinc-100">
                    {roomState.phase === 'match_over' ? roomState.matchWinner : roomState.roundWinner}
                  </span>
                </div>
                <div>cfg {roomState.configVersion}</div>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800 text-zinc-400">
                  <tr>
                    <th className="py-2">Medal</th>
                    <th className="py-2">Player</th>
                    <th className="py-2">Hero</th>
                    <th className="py-2">Team</th>
                    <th className="py-2 text-right">K / D / A</th>
                    <th className="py-2 text-right">Damage</th>
                    <th className="py-2 text-right">Heal</th>
                    <th className="py-2 text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800 font-mono-tabular">
                  {sortedSummaryActors.map((a) => {
                    const mv = getMedalVisual(a.medal);
                    const isSelf = a.id === playerId;
                    return (
                      <tr key={a.id} className={isSelf ? 'bg-zinc-800/45' : undefined}>
                        <td className="py-2.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-sans text-[11px] font-bold ${mv.boxCls}`}
                          >
                            {a.medal === 'MVP' ? (
                              <Crown className="h-3 w-3" />
                            ) : a.medal === 'MVP_LOSS' ? (
                              <Award className="h-3 w-3" />
                            ) : (
                              <Medal className="h-3 w-3" />
                            )}
                            {mv.label}
                          </span>
                        </td>
                        <td className="py-2.5 font-sans">
                          <div className={`font-semibold ${isSelf ? 'text-amber-300' : 'text-zinc-100'}`}>
                            {a.name}
                          </div>
                          {a.mvpBadge && <div className="text-[10px] text-zinc-400">{a.mvpBadge}</div>}
                        </td>
                        <td className="py-2.5 font-sans text-zinc-300">
                          {configs.characters[a.character]?.name}
                        </td>
                        <td className="py-2.5 text-zinc-400">{a.team}</td>
                        <td className="py-2.5 text-right text-zinc-100">
                          {a.kills} / {a.deaths} / {a.assists}
                        </td>
                        <td className="py-2.5 text-right text-zinc-200">{a.damageDealt}</td>
                        <td className="py-2.5 text-right text-emerald-400">{a.healingDone}</td>
                        <td className={`py-2.5 text-right text-sm font-bold ${mv.textCls}`}>
                          {a.rating.toFixed(1)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              {roomState.phase === 'round_over' && (
                <span className="text-xs text-zinc-400">Advancing to next round automatically...</span>
              )}
              {isHost && roomState.phase === 'round_over' && (
                <button
                  onClick={onNextRound}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
                >
                  Next Round
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
              {isHost && roomState.phase === 'match_over' && (
                <button
                  onClick={onReturnLobby}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
                >
                  <RotateCw className="h-4 w-4" />
                  Return to Lobby
                </button>
              )}
              {!isHost && (
                <button
                  onClick={onLeaveRoom}
                  className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-sm font-medium text-zinc-200 hover:bg-zinc-700"
                >
                  Leave Room
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
