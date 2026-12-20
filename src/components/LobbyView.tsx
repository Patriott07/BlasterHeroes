import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Bot,
  Check,
  Copy,
  Eye,
  MessageSquare,
  Play,
  Plus,
  Send,
  Swords,
  Target,
  Trash2,
  Users,
} from 'lucide-react';
import { getRoleMeta } from '../../shared/roles';
import type {
  BotDifficulty,
  CharacterId,
  CustomMatchSettings,
  GameConfigsPayload,
  ModeId,
  RoomStateSnapshot,
  RoomSummary,
  TeamId,
} from '../../shared/types';
import { HeroPicker } from './HeroPicker';

import arenaBg from '../assets/images/esports_arena_hall_1797727430005.jpg';

const ARENA_BG = arenaBg;

interface LobbyViewProps {
  playerId: string;
  playerName: string;
  onPlayerNameChange: (name: string) => void;
  configs: GameConfigsPayload;
  rooms: RoomSummary[];
  lanUrls: string[];
  currentRoom: RoomStateSnapshot | null;
  selectedMode: ModeId;
  onSelectMode: (mode: ModeId) => void;
  selectedMapId: string;
  onSelectMapId: (mapId: string) => void;
  selectedChar: CharacterId;
  onSelectChar: (char: CharacterId) => void;
  joinCode: string;
  onJoinCodeChange: (code: string) => void;
  onCreateRoom: (overrideMode?: ModeId, asSpectator?: boolean) => void;
  onQuickPlayBots: (overrideMode?: ModeId) => void;
  onStartMatchmaking: (overrideMode?: ModeId) => void;
  onJoinRoom: (code: string, asSpectator?: boolean) => void;
  onLeaveRoom: () => void;
  onUpdateSelection: (patch: {
    character?: CharacterId;
    team?: TeamId;
    mode?: ModeId;
    mapId?: string;
    ready?: boolean;
  }) => void;
  onSetSpectator: (isSpectator: boolean) => void;
  onAddBot: (team?: TeamId, character?: CharacterId) => void;
  onRemoveBot: (botId: string) => void;
  onFillBots: () => void;
  onSwapSides: () => void;
  onUpdateCustomSettings: (
    settings: Partial<Pick<CustomMatchSettings, 'maxPerTeam' | 'targetKills' | 'roundDurationSec' | 'botDifficulty'>>,
  ) => void;
  onSendChat: (text: string) => void;
  onStartMatch: () => void;
}

export function LobbyView(props: LobbyViewProps) {
  const {
    playerId,
    playerName,
    onPlayerNameChange,
    configs,
    rooms,
    lanUrls,
    currentRoom,
    selectedMode,
    onSelectMode,
    selectedMapId,
    onSelectMapId,
    selectedChar,
    onSelectChar,
    joinCode,
    onJoinCodeChange,
    onCreateRoom,
    onQuickPlayBots,
    onStartMatchmaking,
    onJoinRoom,
    onLeaveRoom,
    onUpdateSelection,
    onSetSpectator,
    onAddBot,
    onRemoveBot,
    onFillBots,
    onSwapSides,
    onUpdateCustomSettings,
    onSendChat,
    onStartMatch,
  } = props;

  const [copied, setCopied] = useState(false);
  const [joinAsSpec, setJoinAsSpec] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [showHeroDrawer, setShowHeroDrawer] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const modeList = Object.values(configs.modes);
  const mapList = Object.values(configs.maps);
  const heroList = Object.values(configs.characters);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentRoom?.chatMessages?.length]);

  const handleCopyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    onSendChat(chatInput.trim());
    setChatInput('');
  };

  if (currentRoom) {
    const isHost = currentRoom.hostId === playerId;
    const modeCfg = configs.modes[currentRoom.mode];
    const selfLobby = currentRoom.players.find((p) => p.id === playerId);
    const activeChar = selfLobby?.character ?? selectedChar;
    const isSpec = Boolean(selfLobby?.isSpectator || selfLobby?.team === 'SPEC');

    const activePlayers = currentRoom.players.filter((p) => !p.isSpectator && p.team !== 'SPEC');
    const teamA = activePlayers.filter((p) => p.team === 'A');
    const teamB = activePlayers.filter((p) => p.team === 'B');
    const spectators = currentRoom.players.filter((p) => p.isSpectator || p.team === 'SPEC');
    const perTeamSlots =
      currentRoom.mode === 'custom'
        ? currentRoom.customSettings?.maxPerTeam ?? 3
        : currentRoom.mode === 'duel'
          ? 1
          : currentRoom.mode === 'practice'
            ? 1
            : 3;

    const cs = currentRoom.customSettings;

    const renderTeamColumn = (team: 'A' | 'B', members: typeof teamA) => {
      const isA = team === 'A';
      const borderTone = isA ? 'border-sky-500/35' : 'border-rose-500/35';
      const headTone = isA ? 'text-sky-400' : 'text-rose-400';
      const bgTone = isA ? 'bg-sky-950/20' : 'bg-rose-950/20';
      const slotCount = Math.max(perTeamSlots, members.length);

      return (
        <div className={`rounded-xl border ${borderTone} ${bgTone} p-4`}>
          <div className="mb-3 flex items-center justify-between">
            <div className={`font-display text-sm font-bold tracking-wide uppercase ${headTone}`}>
              Team {team} ({members.length}/{perTeamSlots})
            </div>
            {!isSpec && selfLobby?.team !== team && modeCfg.teams === 2 && currentRoom.mode !== 'practice' && (
              <button
                onClick={() => onUpdateSelection({ team })}
                className="rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-500"
              >
                Switch Here
              </button>
            )}
          </div>

          <div className="space-y-2">
            {Array.from({ length: slotCount }).map((_, idx) => {
              const p = members[idx];
              if (!p) {
                return (
                  <div
                    key={`${team}_empty_${idx}`}
                    className="flex h-16 items-center justify-between rounded-lg border border-dashed border-zinc-800 bg-zinc-950/45 px-3"
                  >
                    <span className="text-xs text-zinc-500">Empty Slot {idx + 1}</span>
                    {isHost && currentRoom.mode !== 'practice' && (
                      <button
                        onClick={() => onAddBot(team)}
                        className={`inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs font-medium transition-colors hover:bg-zinc-800 ${headTone}`}
                      >
                        <Bot className="h-3.5 w-3.5" />
                        Add Bot
                      </button>
                    )}
                  </div>
                );
              }
              const heroCfg = configs.characters[p.character];
              const isMe = p.id === playerId;
              return (
                <div
                  key={p.id}
                  className={`flex h-16 items-center justify-between gap-2 rounded-lg border px-3 ${
                    isMe ? 'border-amber-500/70 bg-zinc-900' : 'border-zinc-800 bg-zinc-950/80'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/15 font-display text-sm font-bold text-zinc-950"
                      style={{ backgroundColor: heroCfg?.color ?? '#fbbf24' }}
                    >
                      {(heroCfg?.name ?? p.character).slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className={`truncate text-sm font-semibold ${isMe ? 'text-amber-300' : 'text-zinc-100'}`}>
                          {p.name}
                        </span>
                        {p.id === currentRoom.hostId && (
                          <span className="text-[10px] font-bold uppercase text-amber-400">Host</span>
                        )}
                        {p.isBot && <span className="text-[10px] uppercase text-zinc-500">Bot</span>}
                      </div>
                      <div className="truncate text-xs text-zinc-400">
                        {heroCfg?.name ?? p.character} ·{' '}
                        <span style={{ color: getRoleMeta(heroCfg?.role).color }}>
                          {getRoleMeta(heroCfg?.role).label}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {isHost && p.isBot ? (
                      <>
                        <select
                          aria-label={`Select hero for ${p.name}`}
                          value={p.character}
                          onChange={(e) => {
                            const nextHero = e.target.value as CharacterId;
                            onRemoveBot(p.id);
                            onAddBot(team, nextHero);
                          }}
                          className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1 text-[11px] text-zinc-200 outline-none"
                        >
                          {heroList.map((h) => (
                            <option key={h.id} value={h.id}>
                              {h.name}
                            </option>
                          ))}
                        </select>
                        <button
                          onClick={() => onRemoveBot(p.id)}
                          className="rounded p-1.5 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-rose-400"
                          title="Remove Bot"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : (
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                          p.ready ? 'bg-emerald-500/20 text-emerald-300' : 'bg-zinc-800 text-zinc-400'
                        }`}
                      >
                        {p.ready ? 'Ready' : 'Pick'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    };

    return (
      <div className="mx-auto max-w-[1200px] px-6 py-6">
        {/* Top Lobby Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-5">
          <div>
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-zinc-400 font-mono-tabular">
              <button
                onClick={() => handleCopyCode(currentRoom.roomCode)}
                className="inline-flex items-center gap-1.5 rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-semibold text-amber-400 hover:border-amber-500"
                title="Copy Room Code"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                ROOM {currentRoom.roomCode}
              </button>
              <span>cfg {currentRoom.configVersion}</span>
              <span aria-hidden="true">·</span>
              <span>{activePlayers.length}/{modeCfg.teams === 2 ? perTeamSlots * 2 : modeCfg.maxPlayers} combatants</span>
              {spectators.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{spectators.length} spectator{spectators.length > 1 ? 's' : ''}</span>
                </>
              )}
            </div>
            <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-zinc-100">
              {modeCfg.name} — {configs.maps[currentRoom.mapId]?.name ?? currentRoom.mapId}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!isSpec && (
              <button
                onClick={() => setShowHeroDrawer((v) => !v)}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition-colors hover:bg-zinc-800 whitespace-nowrap"
              >
                {showHeroDrawer ? 'Hide Hero Picker' : `Hero: ${configs.characters[activeChar]?.name}`}
              </button>
            )}
            {!isHost && !isSpec && (
              <button
                onClick={() => onUpdateSelection({ ready: !selfLobby?.ready })}
                className={`rounded-lg border px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  selfLobby?.ready
                    ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
                }`}
              >
                {selfLobby?.ready ? 'Ready!' : 'Mark Ready'}
              </button>
            )}
            <button
              onClick={onLeaveRoom}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800 whitespace-nowrap"
            >
              Leave Room
            </button>
            {isHost && (
              <button
                onClick={onStartMatch}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2 text-sm font-semibold text-zinc-950 transition-colors hover:bg-amber-400 whitespace-nowrap"
              >
                <Play className="h-4 w-4" />
                {isSpec ? 'Watch NPC Match' : 'Start Match'}
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Hero Picker */}
        {showHeroDrawer && !isSpec && (
          <div className="mt-5 rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
            <HeroPicker
              characters={configs.characters}
              selectedChar={activeChar}
              onSelectChar={(c) => {
                onSelectChar(c);
                onUpdateSelection({ character: c });
              }}
            />
          </div>
        )}

        {/* ML-Style Split VS Arena */}
        {modeCfg.teams === 2 ? (
          <div className="mt-6 grid grid-cols-1 items-start gap-4 lg:grid-cols-11">
            <div className="lg:col-span-5">{renderTeamColumn('A', teamA)}</div>
            <div className="flex flex-col items-center justify-center gap-3 py-4 lg:col-span-1">
              <div className="font-display text-2xl font-extrabold tracking-widest text-zinc-500">VS</div>
              {isHost && currentRoom.mode !== 'practice' && (
                <>
                  <button
                    onClick={onSwapSides}
                    title="Swap Team Sides"
                    className="rounded-lg border border-zinc-700 bg-zinc-900 p-2 text-zinc-300 transition-colors hover:border-amber-500 hover:text-amber-300"
                  >
                    <ArrowLeftRight className="h-4 w-4" />
                  </button>
                  <button
                    onClick={onFillBots}
                    title="Fill Empty Slots with Bots"
                    className="inline-flex flex-col items-center rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-[10px] font-semibold text-amber-300 transition-colors hover:border-amber-500"
                  >
                    <Bot className="h-4 w-4" />
                    Fill
                  </button>
                </>
              )}
            </div>
            <div className="lg:col-span-5">{renderTeamColumn('B', teamB)}</div>
          </div>
        ) : (
          <div className="mt-6 rounded-xl border border-amber-500/30 bg-zinc-900/50 p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="font-display text-sm font-bold uppercase text-amber-400">
                FFA Combatants ({activePlayers.length}/{modeCfg.maxPlayers})
              </span>
              {isHost && (
                <button
                  onClick={onFillBots}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-zinc-800"
                >
                  <Bot className="h-3.5 w-3.5" />
                  Fill Bots
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {activePlayers.map((p) => {
                const heroCfg = configs.characters[p.character];
                return (
                  <div key={p.id} className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/80 px-3 py-2.5">
                    <div>
                      <div className="text-sm font-semibold text-zinc-100">{p.name}</div>
                      <div className="text-xs text-zinc-400">
                        {heroCfg?.name} ·{' '}
                        <span style={{ color: getRoleMeta(heroCfg?.role).color }}>
                          {getRoleMeta(heroCfg?.role).label}
                        </span>
                      </div>
                    </div>
                    {isHost && p.isBot && (
                      <button onClick={() => onRemoveBot(p.id)} className="text-zinc-500 hover:text-rose-400">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Spectator Slots Row */}
        {currentRoom.mode !== 'practice' && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/50 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                <Eye className="h-4 w-4 text-violet-400" />
                Spectators ({spectators.length}):
              </span>
              {spectators.length === 0 ? (
                <span className="text-xs text-zinc-500">None yet — join here to watch pure NPC vs NPC or live matches.</span>
              ) : (
                spectators.map((s) => (
                  <span
                    key={s.id}
                    className={`rounded-md border px-2 py-0.5 text-xs font-medium ${
                      s.id === playerId
                        ? 'border-violet-400 bg-violet-500/15 text-violet-200'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-300'
                    }`}
                  >
                    {s.name}
                    {s.id === currentRoom.hostId ? ' (Host)' : ''}
                  </span>
                ))
              )}
            </div>
            <button
              onClick={() => onSetSpectator(!isSpec)}
              className="rounded-lg border border-violet-500/50 bg-violet-500/10 px-3 py-1.5 text-xs font-semibold text-violet-200 transition-colors hover:bg-violet-500/20 whitespace-nowrap"
            >
              {isSpec ? 'Return to Player Slot' : 'Move to Spectator'}
            </button>
          </div>
        )}

        {/* Bottom Row: Host Settings + Real-Time Lobby Chat */}
        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Match Configuration */}
          <div className="space-y-4 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 lg:col-span-7">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-medium text-zinc-400">Game Mode</label>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                  {modeList.map((m) => (
                    <button
                      key={m.id}
                      disabled={!isHost}
                      onClick={() => onUpdateSelection({ mode: m.id })}
                      className={`rounded-lg border px-2.5 py-1.5 text-left text-xs font-medium transition-colors whitespace-nowrap truncate disabled:opacity-70 ${
                        currentRoom.mode === m.id
                          ? 'border-amber-500 bg-amber-500/10 text-amber-300'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      {m.name}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-400">Arena Map</label>
                <div className="mt-1.5 space-y-1.5">
                  {mapList.map((mp) => (
                    <button
                      key={mp.id}
                      disabled={!isHost}
                      onClick={() => onUpdateSelection({ mapId: mp.id })}
                      className={`w-full rounded-lg border px-3 py-1.5 text-left text-xs font-medium transition-colors disabled:opacity-70 ${
                        currentRoom.mapId === mp.id
                          ? 'border-amber-500 bg-amber-500/10 text-amber-300'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      {mp.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {currentRoom.mode === 'custom' && cs && (
              <div className="grid grid-cols-2 gap-3 border-t border-zinc-800 pt-4 sm:grid-cols-4">
                <div>
                  <label className="block text-[11px] font-medium text-zinc-400">Team Size</label>
                  <select
                    disabled={!isHost}
                    value={cs.maxPerTeam}
                    onChange={(e) => onUpdateCustomSettings({ maxPerTeam: Number(e.target.value) })}
                    className="mt-1 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-100"
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n}v{n}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-zinc-400">Bot Difficulty</label>
                  <select
                    disabled={!isHost}
                    value={cs.botDifficulty}
                    onChange={(e) => onUpdateCustomSettings({ botDifficulty: e.target.value as BotDifficulty })}
                    className="mt-1 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-100 capitalize"
                  >
                    <option value="easy">Easy</option>
                    <option value="normal">Normal</option>
                    <option value="hard">Hard</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-zinc-400">Target Kills</label>
                  <input
                    type="number"
                    min={5}
                    max={50}
                    disabled={!isHost}
                    value={cs.targetKills}
                    onChange={(e) => onUpdateCustomSettings({ targetKills: Number(e.target.value) })}
                    className="mt-1 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 font-mono-tabular text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-zinc-400">Duration (sec)</label>
                  <input
                    type="number"
                    min={60}
                    max={600}
                    step={30}
                    disabled={!isHost}
                    value={cs.roundDurationSec}
                    onChange={(e) => onUpdateCustomSettings({ roundDurationSec: Number(e.target.value) })}
                    className="mt-1 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 font-mono-tabular text-xs text-zinc-100"
                  />
                </div>
              </div>
            )}

            <div className="border-t border-zinc-800 pt-3 text-xs text-zinc-400">
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <span>Move: WASD</span>
                <span>Aim: Mouse</span>
                <span>Attack: LMB</span>
                <span>Skill: Q / RMB</span>
                <span>Ult: Space</span>
                <span>Emote: E / 1-6</span>
                <span>Scoreboard: Tab</span>
              </div>
              {lanUrls.length > 0 && (
                <div className="mt-2">
                  LAN URL: <span className="font-mono-tabular text-amber-400">{lanUrls[0]}</span>
                </div>
              )}
            </div>
          </div>

          {/* Real-Time Lobby Chat */}
          <div className="flex flex-col rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 lg:col-span-5">
            <div className="flex items-center gap-2 border-b border-zinc-800 pb-2 text-xs font-semibold text-zinc-300">
              <MessageSquare className="h-4 w-4 text-amber-400" />
              Lobby Chat
            </div>
            <div className="mt-2 h-44 space-y-1.5 overflow-y-auto pr-1 text-xs">
              {(currentRoom.chatMessages ?? []).length === 0 ? (
                <div className="py-6 text-center text-zinc-500">Say hello or coordinate picks before launch.</div>
              ) : (
                (currentRoom.chatMessages ?? []).map((msg) => (
                  <div key={msg.id} className={msg.isSystem ? 'italic text-zinc-500' : 'text-zinc-200'}>
                    {!msg.isSystem && (
                      <span
                        className={`mr-1.5 font-semibold ${
                          msg.team === 'A'
                            ? 'text-sky-400'
                            : msg.team === 'B'
                              ? 'text-rose-400'
                              : msg.team === 'SPEC'
                                ? 'text-violet-400'
                                : 'text-amber-400'
                        }`}
                      >
                        {msg.senderName}:
                      </span>
                    )}
                    <span>{msg.text}</span>
                  </div>
                ))
              )}
              <div ref={chatEndRef} />
            </div>
            <form onSubmit={handleChatSubmit} className="mt-3 flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                maxLength={180}
                placeholder="Type a message..."
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100 outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                className="rounded-lg bg-zinc-800 px-3 py-1.5 text-zinc-200 transition-colors hover:bg-amber-500 hover:text-zinc-950"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // Home / Editorial Esports Arena Lobby Screen (Hero draft moved to Hero Select & Custom Room)
  const totalHeroes = heroList.length;

  return (
    <div className="relative min-h-[calc(100vh-65px)] overflow-hidden bg-zinc-950">
      {/* Brutalist Esports Arena Key Art Backdrop */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[480px] overflow-hidden">
        <img
          src={ARENA_BG}
          alt="Chaos Blast Esports Arena"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover object-center opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-zinc-950/35 via-zinc-950/60 to-zinc-950" />
        <div className="absolute inset-0 bg-gradient-to-r from-zinc-950/80 via-transparent to-zinc-950/80" />
      </div>

      <div className="relative z-10 mx-auto max-w-[1200px] px-6 py-10">
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          <div className="space-y-8 lg:col-span-8">
            <div className="space-y-3 border-b border-zinc-800/80 pb-7">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-tabular text-xs uppercase tracking-wider text-amber-300/90">
                <span>Top-Down 3D Arena Brawler</span>
                <span aria-hidden="true" className="text-zinc-600">·</span>
                <span>{totalHeroes} Heroes · 7 Classes</span>
                <span aria-hidden="true" className="text-zinc-600">·</span>
                <span>6 Battle Spells</span>
                <span aria-hidden="true" className="text-zinc-600">·</span>
                <span className="text-zinc-400">cfg {configs.configVersion}</span>
              </div>
              <h1 className="font-display text-4xl font-bold tracking-tight text-zinc-50 text-balance sm:text-5xl">
                Chaos Blast Arena
              </h1>
              <p className="max-w-2xl text-sm leading-relaxed text-zinc-300">
                Masuk antrean untuk memilih hero 3D dan battle spell di tahap draft, atau buat Custom Room hingga 5v5, Practice Arena, dan Spectator NPC vs NPC.
              </p>
            </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-zinc-400">Callsign</label>
              <input
                type="text"
                value={playerName}
                onChange={(e) => onPlayerNameChange(e.target.value)}
                maxLength={18}
                placeholder="Player Name"
                className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-zinc-900/90 px-3.5 py-2.5 text-sm text-zinc-100 outline-none transition-colors focus:border-amber-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-zinc-400">Arena Map</label>
              <select
                value={selectedMapId}
                onChange={(e) => onSelectMapId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-zinc-900/90 px-3.5 py-2.5 text-sm text-zinc-100 outline-none transition-colors focus:border-amber-500"
              >
                {mapList.map((mp) => (
                  <option key={mp.id} value={mp.id}>
                    {mp.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2">
              <label className="block text-xs font-medium uppercase tracking-wider text-zinc-400">Game Mode</label>
              <span className="font-mono-tabular text-[11px] text-zinc-500">
                Pemilihan hero &amp; battle spell dilakukan saat Draft / Room
              </span>
            </div>
            <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {modeList.map((m) => {
                const active = selectedMode === m.id;
                return (
                  <button
                    key={m.id}
                    onClick={() => onSelectMode(m.id)}
                    className={`rounded-xl border p-4 text-left transition-colors ${
                      active
                        ? 'border-amber-500 bg-zinc-900/95'
                        : 'border-zinc-800/90 bg-zinc-950/75 hover:border-zinc-700 hover:bg-zinc-900/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`font-display text-sm font-bold ${active ? 'text-amber-300' : 'text-zinc-100'}`}>
                        {m.name}
                      </span>
                      <span className="text-xs font-mono-tabular text-zinc-500">
                        {m.roundDurationSec > 1000 ? 'INF' : `${m.roundDurationSec}s`}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-400 line-clamp-2">{m.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              onClick={() => onStartMatchmaking()}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-6 py-3 text-sm font-bold text-zinc-950 shadow-lg shadow-amber-500/20 transition-all hover:bg-amber-400 active:scale-[0.98] whitespace-nowrap"
            >
              <Play className="h-4 w-4" />
              Find Match
            </button>
            <button
              onClick={() => onQuickPlayBots()}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-500/50 bg-amber-500/10 px-4 py-3 text-sm font-semibold text-amber-200 transition-colors hover:bg-amber-500/20 whitespace-nowrap"
            >
              Instant Solo Bots
            </button>
            <button
              onClick={() => onCreateRoom('custom', false)}
              className="inline-flex items-center gap-2 rounded-xl border border-sky-500/60 bg-sky-500/10 px-4 py-3 text-sm font-semibold text-sky-200 transition-colors hover:bg-sky-500/20 whitespace-nowrap"
            >
              <Swords className="h-4 w-4" />
              Custom Room
            </button>
            <button
              onClick={() => onCreateRoom('custom', true)}
              className="inline-flex items-center gap-2 rounded-lg border border-violet-500/60 bg-violet-500/10 px-4 py-2.5 text-sm font-semibold text-violet-200 transition-colors hover:bg-violet-500/20 whitespace-nowrap"
            >
              <Eye className="h-4 w-4" />
              Watch NPC vs NPC
            </button>
            <button
              onClick={() => onQuickPlayBots('practice')}
              className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/60 bg-emerald-500/10 px-4 py-2.5 text-sm font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/20 whitespace-nowrap"
            >
              <Target className="h-4 w-4" />
              Practice Arena
            </button>
            <button
              onClick={() => onCreateRoom()}
              className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-medium text-zinc-100 transition-colors hover:bg-zinc-800 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              Host Room
            </button>
          </div>
        </div>

        <div className="space-y-6 lg:col-span-4">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
            <h2 className="text-sm font-semibold text-zinc-200">Join by Room Code</h2>
            <div className="mt-3 flex gap-2">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => onJoinCodeChange(e.target.value.toUpperCase())}
                placeholder="ABCD"
                maxLength={6}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono-tabular text-sm uppercase tracking-wider text-zinc-100 outline-none focus:border-amber-500"
              />
              <button
                onClick={() => joinCode.trim() && onJoinRoom(joinCode.trim(), joinAsSpec)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 px-4 py-2 text-sm font-semibold text-zinc-950 transition-colors hover:bg-white whitespace-nowrap shrink-0"
              >
                Join
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
            <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-xs text-zinc-400">
              <input
                type="checkbox"
                checked={joinAsSpec}
                onChange={(e) => setJoinAsSpec(e.target.checked)}
                className="rounded border-zinc-700 bg-zinc-950 accent-violet-500"
              />
              Join as Spectator (Watch Only)
            </label>
            {lanUrls.length > 0 && (
              <div className="mt-4 border-t border-zinc-800 pt-3 text-xs text-zinc-400">
                <div>LAN Host Address:</div>
                <div className="mt-1 font-mono-tabular text-zinc-200">{lanUrls.join(' · ')}</div>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-zinc-200">Active LAN Rooms</h2>
              <span className="text-xs font-mono-tabular text-zinc-400">{rooms.length} open</span>
            </div>
            {rooms.length === 0 ? (
              <div className="mt-4 flex flex-col items-center justify-center rounded-lg border border-dashed border-zinc-800 py-8 text-center">
                <Users className="h-6 w-6 text-zinc-600" />
                <p className="mt-2 text-xs text-zinc-400">No active rooms yet. Host a room or launch a match.</p>
              </div>
            ) : (
              <div className="mt-3 divide-y divide-zinc-800">
                {rooms.map((r) => (
                  <div key={r.roomCode} className="flex items-center justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular text-sm font-semibold text-amber-400">
                          {r.roomCode}
                        </span>
                        <span className="truncate text-sm font-medium text-zinc-200">
                          {configs.modes[r.mode]?.name ?? r.mode}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-zinc-400 font-mono-tabular">
                        {r.playerCount}/{r.maxPlayers}
                        {r.spectatorCount ? ` +${r.spectatorCount}spec` : ''} · {r.phase}
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      <button
                        onClick={() => onJoinRoom(r.roomCode, true)}
                        title="Watch as Spectator"
                        className="rounded-lg border border-violet-500/40 bg-violet-950/40 px-2.5 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-900/50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => onJoinRoom(r.roomCode, false)}
                        className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
                      >
                        Join
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          </div>
        </div>
      </div>
    </div>
  );
}
