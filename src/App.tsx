import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  BattleSpellId,
  CharacterId,
  ClientMessage,
  CustomMatchSettings,
  GameConfigsPayload,
  ModeId,
  PlayerInput,
  PracticeAction,
  RoomStateSnapshot,
  RoomSummary,
  ServerMessage,
  TeamId,
} from '../shared/types';
import { ArenaViewport } from './components/ArenaViewport';
import { BalanceEditor } from './components/BalanceEditor';
import { HeroesCatalog } from './components/HeroesCatalog';
import { LobbyView } from './components/LobbyView';
import {
  HeroSelectScreen,
  LoadingVsScreen,
  MatchmakingScreen,
} from './components/MatchFlowOverlay';
import { TelemetryPanel } from './components/TelemetryPanel';

type ActiveTab = 'lobby' | 'heroes' | 'balance' | 'telemetry';
type FlowStage = 'idle' | 'matchmaking' | 'hero' | 'loading';

export default function App() {
  const wsRef = useRef<WebSocket | null>(null);
  const quickBotAutoStartRef = useRef<boolean>(false);
  const pendingQuickShowRef = useRef<{ heroId: CharacterId; rivalHeroId: CharacterId } | null>(null);
  const snapshotListenerRef = useRef<((snap: RoomStateSnapshot) => void) | null>(null);
  const lastUiSyncRef = useRef(0);
  const prevPhaseRef = useRef<RoomStateSnapshot['phase'] | null>(null);
  const prevModeRef = useRef<ModeId | null>(null);
  const configsRef = useRef<GameConfigsPayload | null>(null);
  const latestLobbyPlayersRef = useRef<RoomStateSnapshot['players']>([]);
  const latestWallsRef = useRef<RoomStateSnapshot['walls']>(undefined);
  const latestChatRef = useRef<RoomStateSnapshot['chatMessages']>(undefined);
  const playerIdRef = useRef('');

  const [connected, setConnected] = useState(false);
  const [playerId, setPlayerId] = useState('');
  const [pingMs, setPingMs] = useState(0);
  const [configs, setConfigs] = useState<GameConfigsPayload | null>(null);
  const [lanUrls, setLanUrls] = useState<string[]>([]);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [currentRoom, setCurrentRoom] = useState<RoomStateSnapshot | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('lobby');
  const [flowStage, setFlowStage] = useState<FlowStage>('idle');
  const [matchmakingMode, setMatchmakingMode] = useState<ModeId>('duel');
  const [playerName, setPlayerName] = useState('Player 1');
  const [selectedMode, setSelectedMode] = useState<ModeId>('duel');
  const [selectedMapId, setSelectedMapId] = useState('symmetric_arena');
  const [selectedChar, setSelectedChar] = useState<CharacterId>('garo');
  const [selectedSpell, setSelectedSpell] = useState<BattleSpellId>('flicker');
  const [joinCode, setJoinCode] = useState('');

  const flowStageRef = useRef<FlowStage>('idle');
  flowStageRef.current = flowStage;
  configsRef.current = configs;
  playerIdRef.current = playerId;

  const sendWs = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const registerSnapshotListener = useCallback((fn: ((snap: RoomStateSnapshot) => void) | null) => {
    snapshotListenerRef.current = fn;
  }, []);

  useEffect(() => {
    let disposed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) return;
        setConnected(true);
        setErrorBanner(null);
        ws.send(JSON.stringify({ type: 'ping', t: performance.now() } satisfies ClientMessage));
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping', t: performance.now() } satisfies ClientMessage));
          }
        }, 1500);
      };

      ws.onmessage = (event) => {
        let msg: ServerMessage;
        try {
          msg = JSON.parse(event.data as string) as ServerMessage;
        } catch {
          return;
        }

        if (msg.type === 'pong') {
          const rtt = Math.max(1, Math.round(performance.now() - msg.t));
          setPingMs(rtt);
        } else if (msg.type === 'welcome') {
          setPlayerId(msg.playerId);
          setConfigs(msg.config);
          setLanUrls(msg.lanUrls);
        } else if (msg.type === 'rooms_list') {
          setRooms(msg.rooms);
        } else if (msg.type === 'config_updated') {
          setConfigs(msg.config);
        } else if (msg.type === 'room_state') {
          const raw = msg.state;
          // Preserve cached lobby players, walls, and chat on compact delta frames
          if (raw.players && raw.players.length > 0) {
            latestLobbyPlayersRef.current = raw.players;
          }
          if (raw.walls) {
            latestWallsRef.current = raw.walls;
          }
          if (raw.chatMessages) {
            latestChatRef.current = raw.chatMessages;
          }
          const merged: RoomStateSnapshot = {
            ...raw,
            players: raw.players.length > 0 ? raw.players : latestLobbyPlayersRef.current,
            walls: raw.walls ?? latestWallsRef.current,
            chatMessages: raw.chatMessages ?? latestChatRef.current,
          };

          // Push directly to Three.js engine at full 30Hz (zero React overhead!)
          snapshotListenerRef.current?.(merged);

          const now = performance.now();
          const mustSync =
            merged.phase !== prevPhaseRef.current ||
            merged.mode !== prevModeRef.current ||
            merged.events.length > 0 ||
            raw.players.length > 0 ||
            Boolean(raw.chatMessages) ||
            merged.phase !== 'playing' ||
            now - lastUiSyncRef.current >= 120;

          if (mustSync) {
            const wasLobby = prevPhaseRef.current === 'lobby';
            prevPhaseRef.current = merged.phase;
            prevModeRef.current = merged.mode;
            lastUiSyncRef.current = now;
            if (wasLobby && merged.phase === 'playing' && flowStageRef.current === 'idle') {
              setFlowStage('loading');
            }
            setCurrentRoom(merged);
          }

          if (pendingQuickShowRef.current && merged.phase === 'lobby') {
            const qs = pendingQuickShowRef.current;
            pendingQuickShowRef.current = null;
            ws.send(
              JSON.stringify({
                type: 'update_custom_settings',
                settings: {
                  maxPerTeam: 1,
                  targetKills: 5,
                  roundDurationSec: 120,
                  botDifficulty: 'normal',
                },
              } satisfies ClientMessage),
            );
            ws.send(
              JSON.stringify({
                type: 'add_bot',
                team: 'A',
                character: qs.heroId,
              } satisfies ClientMessage),
            );
            ws.send(
              JSON.stringify({
                type: 'add_bot',
                team: 'B',
                character: qs.rivalHeroId,
              } satisfies ClientMessage),
            );
            ws.send(JSON.stringify({ type: 'start_match' } satisfies ClientMessage));
          } else if (quickBotAutoStartRef.current && merged.phase === 'lobby') {
            quickBotAutoStartRef.current = false;
            if (merged.mode !== 'practice') {
              const modeCfg = configsRef.current?.modes[merged.mode];
              const targetTotal =
                merged.mode === 'duel'
                  ? 2
                  : merged.mode === 'chaos'
                    ? 4
                    : Math.min(4, modeCfg?.maxPlayers ?? 4);
              const needed = Math.max(0, targetTotal - merged.players.length);
              for (let i = 0; i < needed; i++) {
                ws.send(JSON.stringify({ type: 'add_bot' } satisfies ClientMessage));
              }
            }
            ws.send(JSON.stringify({ type: 'start_match' } satisfies ClientMessage));
          }
        } else if (msg.type === 'error') {
          setErrorBanner(msg.message);
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        if (pingTimer) clearInterval(pingTimer);
        setConnected(false);
        setPingMs(0);
        setCurrentRoom(null);
        setFlowStage('idle');
        reconnectTimer = setTimeout(connect, 1500);
      };
    };

    connect();

    return () => {
      disposed = true;
      if (pingTimer) clearInterval(pingTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  useEffect(() => {
    fetch('/api/config')
      .then((r) => r.json())
      .then((data: GameConfigsPayload) => {
        setConfigs((prev) => prev ?? data);
      })
      .catch(() => {});
  }, []);

  const handleCreateRoom = (overrideMode?: ModeId, asSpectator = false) => {
    setErrorBanner(null);
    quickBotAutoStartRef.current = false;
    pendingQuickShowRef.current = null;
    latestLobbyPlayersRef.current = [];
    latestChatRef.current = [];
    sendWs({
      type: 'create_room',
      playerName,
      mode: overrideMode ?? selectedMode,
      mapId: selectedMapId,
      character: selectedChar,
      battleSpell: selectedSpell,
      asSpectator,
    });
  };

  const handleQuickShow = useCallback(
    (heroId: CharacterId, rivalHeroId: CharacterId) => {
      setErrorBanner(null);
      quickBotAutoStartRef.current = false;
      pendingQuickShowRef.current = { heroId, rivalHeroId };
      latestLobbyPlayersRef.current = [];
      latestChatRef.current = [];
      setMatchmakingMode('custom');
      setActiveTab('lobby');
      setFlowStage('loading');
      sendWs({
        type: 'create_room',
        playerName,
        mode: 'custom',
        mapId: selectedMapId,
        character: heroId,
        battleSpell: selectedSpell,
        asSpectator: true,
      });
    },
    [playerName, selectedMapId, selectedSpell, sendWs],
  );

  const handleStartMatchmaking = (overrideMode?: ModeId) => {
    setErrorBanner(null);
    setActiveTab('lobby');
    setMatchmakingMode(overrideMode ?? selectedMode);
    setFlowStage('matchmaking');
  };

  const handleMatchmakingMatched = useCallback(() => {
    setFlowStage('hero');
  }, []);

  const handleHeroLockIn = useCallback(() => {
    setErrorBanner(null);
    setFlowStage('loading');
    if (currentRoom && currentRoom.phase === 'lobby') {
      sendWs({
        type: 'set_selection',
        character: selectedChar,
        battleSpell: selectedSpell,
        ready: true,
      });
      sendWs({ type: 'start_match' });
    } else {
      quickBotAutoStartRef.current = true;
      latestLobbyPlayersRef.current = [];
      latestChatRef.current = [];
      sendWs({
        type: 'create_room',
        playerName,
        mode: matchmakingMode,
        mapId: selectedMapId,
        character: selectedChar,
        battleSpell: selectedSpell,
      });
    }
  }, [currentRoom, matchmakingMode, playerName, selectedChar, selectedMapId, selectedSpell, sendWs]);

  const handleLoadingComplete = useCallback(() => {
    setFlowStage('idle');
  }, []);

  const handleQuickPlayBots = (overrideMode?: ModeId) => {
    setErrorBanner(null);
    const targetMode = overrideMode ?? selectedMode;
    setMatchmakingMode(targetMode);
    quickBotAutoStartRef.current = true;
    pendingQuickShowRef.current = null;
    latestLobbyPlayersRef.current = [];
    latestChatRef.current = [];
    setFlowStage('loading');
    sendWs({
      type: 'create_room',
      playerName,
      mode: targetMode,
      mapId: selectedMapId,
      character: selectedChar,
      battleSpell: selectedSpell,
    });
  };

  const handleJoinRoom = (code: string, asSpectator = false) => {
    setErrorBanner(null);
    latestLobbyPlayersRef.current = [];
    latestChatRef.current = [];
    sendWs({
      type: 'join_room',
      roomCode: code,
      playerName,
      character: selectedChar,
      battleSpell: selectedSpell,
      asSpectator,
    });
  };

  const handleLeaveRoom = () => {
    setCurrentRoom(null);
    setFlowStage('idle');
    latestLobbyPlayersRef.current = [];
    latestChatRef.current = [];
    sendWs({ type: 'leave_room' });
  };

  const handleStartRoomMatch = () => {
    setFlowStage('loading');
    sendWs({ type: 'start_match' });
  };

  const handleSendInput = useCallback(
    (input: PlayerInput) => {
      sendWs({ type: 'input', input });
    },
    [sendWs],
  );

  const isLocalSpectator = Boolean(
    currentRoom?.players.find((p) => p.id === playerId)?.isSpectator ||
      currentRoom?.players.find((p) => p.id === playerId)?.team === 'SPEC',
  );

  const showArena = Boolean(currentRoom && currentRoom.phase !== 'lobby' && configs);

  return (
    <>
      <AnimatePresence mode="wait">
        {showArena && currentRoom && configs ? (
          <motion.div
            key="arena-viewport"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="h-screen w-screen overflow-hidden"
          >
            <ArenaViewport
              playerId={playerId}
              isSpectator={isLocalSpectator}
              pingMs={pingMs}
              configs={configs}
              roomState={currentRoom}
              registerSnapshotListener={registerSnapshotListener}
              onSendInput={handleSendInput}
              onSendEmote={(emoteId) => sendWs({ type: 'emote', emoteId })}
              onPracticeAction={(action: PracticeAction) => sendWs({ type: 'practice_action', action })}
              onSetSimSpeed={(speed: 1 | 1.5 | 2) => sendWs({ type: 'set_sim_speed', speed })}
              onTogglePause={() => sendWs({ type: 'toggle_pause' })}
              onNextRound={() => sendWs({ type: 'next_round' })}
              onReturnLobby={() => {
                setFlowStage('idle');
                sendWs({ type: 'return_lobby' });
              }}
              onLeaveRoom={handleLeaveRoom}
            />
          </motion.div>
        ) : (
          <motion.div
            key="shell-view"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            className="min-h-screen bg-zinc-950 text-zinc-100"
          >
      <header className="border-b border-zinc-800 bg-zinc-950">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-6 px-6 py-4">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('lobby');
            }}
            className="font-display text-xl font-bold tracking-tight text-zinc-100 whitespace-nowrap shrink-0"
          >
            Chaos Blast
          </a>

          <nav className="flex items-center gap-5 overflow-x-auto text-sm font-medium">
            {([
              ['lobby', 'Arena Lobby'],
              ['heroes', 'Heroes & Skills'],
              ['balance', 'Balance Config'],
              ['telemetry', 'Match Telemetry'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === id
                    ? 'text-amber-400 underline underline-offset-8'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-3">
            {connected && pingMs > 0 && (
              <span
                className={`hidden font-mono-tabular text-xs font-semibold sm:inline ${
                  pingMs < 60 ? 'text-emerald-400' : pingMs < 120 ? 'text-amber-400' : 'text-rose-400'
                }`}
              >
                {pingMs} ms
              </span>
            )}
            <button
              onClick={() => {
                setActiveTab('lobby');
                if (currentRoom) {
                  handleStartRoomMatch();
                } else {
                  handleStartMatchmaking();
                }
              }}
              disabled={!connected || !configs}
              className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {currentRoom ? 'Start Match' : 'Find Match'}
            </button>
          </div>
        </div>
      </header>

      {errorBanner && (
        <div className="mx-auto mt-4 max-w-[1200px] px-6">
          <div className="flex items-center justify-between rounded-lg border border-rose-500/40 bg-rose-950/40 px-4 py-2.5 text-sm text-rose-200">
            <span>{errorBanner}</span>
            <button
              onClick={() => setErrorBanner(null)}
              className="text-xs font-medium text-rose-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {!configs ? (
        <div className="mx-auto max-w-[1200px] px-6 py-16 text-sm text-zinc-400">
          Connecting to Chaos Blast server...
        </div>
      ) : activeTab === 'lobby' ? (
        <LobbyView
          playerId={playerId}
          playerName={playerName}
          onPlayerNameChange={setPlayerName}
          configs={configs}
          rooms={rooms}
          lanUrls={lanUrls}
          currentRoom={currentRoom}
          selectedMode={selectedMode}
          onSelectMode={setSelectedMode}
          selectedMapId={selectedMapId}
          onSelectMapId={setSelectedMapId}
          selectedChar={selectedChar}
          onSelectChar={setSelectedChar}
          joinCode={joinCode}
          onJoinCodeChange={setJoinCode}
          onCreateRoom={handleCreateRoom}
          onQuickPlayBots={handleQuickPlayBots}
          onStartMatchmaking={handleStartMatchmaking}
          onJoinRoom={handleJoinRoom}
          onLeaveRoom={handleLeaveRoom}
          onUpdateSelection={(patch: {
            character?: CharacterId;
            team?: TeamId;
            mode?: ModeId;
            mapId?: string;
            ready?: boolean;
          }) => sendWs({ type: 'set_selection', ...patch })}
          onSetSpectator={(isSpectator) => sendWs({ type: 'set_spectator', isSpectator })}
          onAddBot={(team, character) => sendWs({ type: 'add_bot', team, character })}
          onRemoveBot={(botId) => sendWs({ type: 'remove_bot', botId })}
          onFillBots={() => sendWs({ type: 'fill_bots' })}
          onSwapSides={() => sendWs({ type: 'swap_sides' })}
          onUpdateCustomSettings={(
            settings: Partial<Pick<CustomMatchSettings, 'maxPerTeam' | 'targetKills' | 'roundDurationSec' | 'botDifficulty'>>,
          ) => sendWs({ type: 'update_custom_settings', settings })}
          onSendChat={(text) => sendWs({ type: 'lobby_chat', text })}
          onStartMatch={handleStartRoomMatch}
        />
      ) : activeTab === 'heroes' ? (
        <HeroesCatalog configs={configs} />
      ) : activeTab === 'balance' ? (
        <BalanceEditor
          configs={configs}
          onConfigsUpdated={(next) => setConfigs(next)}
          onQuickShow={handleQuickShow}
        />
      ) : (
        <TelemetryPanel />
      )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Smooth Match Flow Fullscreen Transitions (Matchmaking -> Hero Draft -> Loading VS) */}
      <AnimatePresence>
        {configs && flowStage === 'matchmaking' && (
          <div key="overlay-matchmaking" className="fixed inset-0 z-50">
            <MatchmakingScreen
              configs={configs}
              modeId={matchmakingMode}
              mapId={selectedMapId}
              selectedChar={selectedChar}
              onCancel={() => setFlowStage('idle')}
              onMatched={handleMatchmakingMatched}
            />
          </div>
        )}
        {configs && flowStage === 'hero' && (
          <div key="overlay-hero" className="fixed inset-0 z-50 overflow-y-auto">
            <HeroSelectScreen
              configs={configs}
              modeId={matchmakingMode}
              mapId={selectedMapId}
              selectedChar={selectedChar}
              onSelectChar={setSelectedChar}
              selectedSpell={selectedSpell}
              onSelectSpell={setSelectedSpell}
              onLockIn={handleHeroLockIn}
              onBack={() => setFlowStage('idle')}
            />
          </div>
        )}
        {configs && flowStage === 'loading' && (
          <div key="overlay-loading" className="fixed inset-0 z-50">
            <LoadingVsScreen
              configs={configs}
              roomState={currentRoom}
              fallbackModeId={matchmakingMode}
              fallbackMapId={selectedMapId}
              fallbackChar={selectedChar}
              fallbackPlayerName={playerName}
              onComplete={handleLoadingComplete}
            />
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
