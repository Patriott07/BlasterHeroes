import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  loadConfigs,
  resetDefaultConfigs,
  saveCharactersConfig,
  saveModesConfig,
} from './server/configLoader.ts';
import {
  clearLogFiles,
  ensureLogFiles,
  getTelemetrySummary,
  readCsvContent,
} from './server/logger.ts';
import { GameRoom } from './server/simulation.ts';
import type { ClientMessage, ServerMessage } from './shared/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

function getLanUrls(port: number): string[] {
  const urls: string[] = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] ?? []) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${port}`);
      }
    }
  }
  return urls;
}

async function startServer(): Promise<void> {
  loadConfigs();
  ensureLogFiles();

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const rooms = new Map<string, GameRoom>();
  const clientRoom = new Map<string, string>();
  const clientSockets = new Map<string, WebSocket>();

  function broadcastConfigUpdate(): void {
    const payload = JSON.stringify({
      type: 'config_updated',
      config: loadConfigs(),
    } satisfies ServerMessage);
    for (const ws of clientSockets.values()) {
      if (ws.readyState === 1) ws.send(payload);
    }
  }

  function broadcastRoomsList(): void {
    const list = [...rooms.values()].map((r) => r.getSummary());
    const payload = JSON.stringify({
      type: 'rooms_list',
      rooms: list,
    } satisfies ServerMessage);
    for (const ws of clientSockets.values()) {
      if (ws.readyState === 1) ws.send(payload);
    }
  }

  // REST API: Config & Telemetry
  app.get('/api/config', (_req, res) => {
    res.json(loadConfigs());
  });

  app.put('/api/config/characters', (req, res) => {
    try {
      const updated = saveCharactersConfig(req.body);
      broadcastConfigUpdate();
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid characters config' });
    }
  });

  app.put('/api/config/modes', (req, res) => {
    try {
      const updated = saveModesConfig(req.body);
      broadcastConfigUpdate();
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid modes config' });
    }
  });

  app.post('/api/config/reset', (_req, res) => {
    const restored = resetDefaultConfigs();
    broadcastConfigUpdate();
    res.json(restored);
  });

  app.get('/api/config/export', (_req, res) => {
    const cfg = loadConfigs();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="chaos-blast-config-${cfg.configVersion}.json"`);
    res.send(JSON.stringify({ version: cfg.configVersion, characters: cfg.characters, modes: cfg.modes }, null, 2));
  });

  app.post('/api/config/import', (req, res) => {
    try {
      const body = req.body as { characters?: unknown; modes?: unknown };
      if (!body || typeof body !== 'object' || (!body.characters && !body.modes)) {
        res.status(400).json({ error: 'JSON harus berisi objek characters dan/atau modes.' });
        return;
      }
      if (body.characters && typeof body.characters === 'object') {
        saveCharactersConfig(body.characters as Record<string, never>);
      }
      if (body.modes && typeof body.modes === 'object') {
        saveModesConfig(body.modes as Record<string, never>);
      }
      const updated = loadConfigs(true);
      broadcastConfigUpdate();
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal memuat config JSON.' });
    }
  });

  app.get('/api/telemetry', (_req, res) => {
    res.json(getTelemetrySummary());
  });

  app.get('/api/logs/:filename', (req, res) => {
    const filename = req.params.filename;
    const csv = readCsvContent(filename);
    if (csv === null) {
      res.status(404).json({ error: 'Log file not found' });
      return;
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  });

  app.post('/api/logs/clear', (_req, res) => {
    clearLogFiles();
    res.json(getTelemetrySummary());
  });

  app.get('/api/docs/:filename', (req, res) => {
    const safeName = path.basename(req.params.filename);
    const allowed = new Set(['GDD_Chaos_Blast.md', 'HERO_SKILLS_AND_DAMAGE.md']);
    if (!allowed.has(safeName)) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    const filePath = path.resolve(process.cwd(), 'docs', safeName);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Document file not generated yet' });
      return;
    }
    const md = fs.readFileSync(filePath, 'utf-8');
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    }
    res.send(md);
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', perMessageDeflate: false });

  function sendTo(ws: WebSocket, msg: ServerMessage): void {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(msg));
    }
  }

  function leaveCurrentRoom(playerId: string): void {
    const code = clientRoom.get(playerId);
    if (!code) return;
    clientRoom.delete(playerId);
    const room = rooms.get(code);
    if (!room) return;
    room.removePlayer(playerId);
    if (!room.hasHumansConnected()) {
      room.destroy();
      rooms.delete(code);
    } else {
      room.broadcastState();
    }
    broadcastRoomsList();
  }

  wss.on('connection', (ws, req) => {
    req.socket?.setNoDelay?.(true);
    const playerId = `p_${crypto.randomBytes(4).toString('hex')}`;
    clientSockets.set(playerId, ws);

    sendTo(ws, {
      type: 'welcome',
      playerId,
      config: loadConfigs(),
      lanUrls: getLanUrls(PORT),
    });
    sendTo(ws, {
      type: 'rooms_list',
      rooms: [...rooms.values()].map((r) => r.getSummary()),
    });

    ws.on('message', (raw) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientMessage;
      } catch {
        return;
      }

      if (msg.type === 'ping') {
        sendTo(ws, { type: 'pong', t: msg.t, serverTime: Date.now() });
        return;
      }

      if (msg.type === 'list_rooms') {
        sendTo(ws, {
          type: 'rooms_list',
          rooms: [...rooms.values()].map((r) => r.getSummary()),
        });
        return;
      }

      if (msg.type === 'create_room') {
        leaveCurrentRoom(playerId);
        let code = '';
        do {
          code = crypto.randomBytes(2).toString('hex').toUpperCase();
        } while (rooms.has(code));

        const cfgs = loadConfigs();
        const mode = cfgs.modes[msg.mode] ? msg.mode : 'duel';
        const mapId = cfgs.maps[msg.mapId] ? msg.mapId : Object.keys(cfgs.maps)[0];

        const room = new GameRoom(code, playerId, mode, mapId);
        room.addPlayer(playerId, msg.playerName, msg.character, ws, false, Boolean(msg.asSpectator), false, msg.battleSpell);
        room.addChatMessage('sys', `Room ${code} created (${cfgs.modes[mode].name}).`, true);
        room.startLoop();
        rooms.set(code, room);
        clientRoom.set(playerId, code);
        room.broadcastState(true);
        broadcastRoomsList();
        return;
      }

      if (msg.type === 'join_room') {
        const code = msg.roomCode.trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          sendTo(ws, { type: 'error', message: `Room ${code} not found.` });
          return;
        }
        const modeCfg = loadConfigs().modes[room.mode];
        const maxActive = room.mode === 'custom' ? room.customSettings.maxPerTeam * 2 : modeCfg.maxPlayers;
        const activeCount = [...room.players.values()].filter((p) => !p.isSpectator).length;
        const joiningAsSpec = Boolean(msg.asSpectator);

        if (!joiningAsSpec && activeCount >= maxActive) {
          const bot = [...room.players.values()].find((p) => p.isBot && !p.isSpectator);
          if (bot) {
            room.removePlayer(bot.id);
          } else {
            sendTo(ws, { type: 'error', message: `Room ${code} is full (${maxActive} max). Join as Spectator instead!` });
            return;
          }
        }
        leaveCurrentRoom(playerId);
        room.addPlayer(playerId, msg.playerName, msg.character, ws, false, joiningAsSpec, false, msg.battleSpell);
        room.addChatMessage('sys', `${msg.playerName} joined${joiningAsSpec ? ' as Spectator' : ''}.`, true);
        clientRoom.set(playerId, code);
        room.broadcastState(true);
        broadcastRoomsList();
        return;
      }

      if (msg.type === 'leave_room') {
        leaveCurrentRoom(playerId);
        return;
      }

      const code = clientRoom.get(playerId);
      if (!code) return;
      const room = rooms.get(code);
      if (!room) return;
      const player = room.players.get(playerId);
      if (!player) return;

      if (msg.type === 'set_selection') {
        if (msg.character && loadConfigs().characters[msg.character]) {
          player.character = msg.character;
        }
        if (msg.battleSpell) {
          room.setBattleSpell(playerId, msg.battleSpell);
        }
        if (msg.team && loadConfigs().modes[room.mode].teams > 0) {
          if (msg.team === 'SPEC') {
            room.setSpectator(playerId, true);
          } else {
            player.isSpectator = false;
            player.team = msg.team;
          }
        }
        if (typeof msg.ready === 'boolean') {
          player.ready = msg.ready;
        }
        if (room.hostId === playerId && room.phase === 'lobby') {
          if (msg.mode && loadConfigs().modes[msg.mode]) {
            room.mode = msg.mode;
            room.rebalanceTeamsForMode();
          }
          if (msg.mapId && loadConfigs().maps[msg.mapId]) {
            room.mapId = msg.mapId;
          }
        }
        room.markPlayersDirty();
        room.broadcastState(true);
        broadcastRoomsList();
        return;
      }

      if (msg.type === 'set_spectator' && room.phase === 'lobby') {
        room.setSpectator(playerId, msg.isSpectator);
        room.broadcastState(true);
        broadcastRoomsList();
        return;
      }

      if (msg.type === 'add_bot' && room.hostId === playerId && room.phase === 'lobby') {
        const added = room.addBot(msg.team, msg.character);
        if (!added) {
          sendTo(ws, { type: 'error', message: 'Room is at max player capacity for this mode.' });
          return;
        }
        room.broadcastState(true);
        broadcastRoomsList();
        return;
      }

      if (msg.type === 'remove_bot' && room.hostId === playerId && room.phase === 'lobby') {
        const target = room.players.get(msg.botId);
        if (target?.isBot) {
          room.removePlayer(msg.botId);
          room.broadcastState(true);
          broadcastRoomsList();
        }
        return;
      }

      if (msg.type === 'fill_bots' && room.hostId === playerId && room.phase === 'lobby') {
        room.fillBots();
        room.broadcastState(true);
        broadcastRoomsList();
        return;
      }

      if (msg.type === 'swap_sides' && room.hostId === playerId && room.phase === 'lobby') {
        room.swapSides();
        room.broadcastState(true);
        return;
      }

      if (msg.type === 'update_custom_settings' && room.hostId === playerId && room.phase === 'lobby') {
        room.updateCustomSettings(msg.settings);
        room.broadcastState(true);
        broadcastRoomsList();
        return;
      }

      if (msg.type === 'lobby_chat') {
        room.addChatMessage(playerId, msg.text);
        room.broadcastState(true);
        return;
      }

      if (msg.type === 'practice_action') {
        room.handlePracticeAction(playerId, msg.action);
        room.broadcastState(true);
        return;
      }

      if (msg.type === 'set_sim_speed' && room.hostId === playerId && room.mode === 'custom') {
        room.setSimSpeed(msg.speed);
        room.broadcastState();
        return;
      }

      if (msg.type === 'toggle_pause' && room.hostId === playerId && room.mode === 'custom') {
        room.togglePause();
        room.broadcastState();
        return;
      }

      if (msg.type === 'start_match' && room.hostId === playerId) {
        const result = room.startMatch();
        if (!result.ok && result.error) {
          sendTo(ws, { type: 'error', message: result.error });
        } else {
          room.broadcastState(true);
          broadcastRoomsList();
        }
        return;
      }

      if (msg.type === 'next_round' && room.hostId === playerId) {
        room.advanceRoundOrReturn();
        room.broadcastState(true);
        return;
      }

      if (msg.type === 'return_lobby' && room.hostId === playerId) {
        room.returnToLobby();
        room.broadcastState(true);
        broadcastRoomsList();
        return;
      }

      if (msg.type === 'emote') {
        room.triggerEmote(playerId, msg.emoteId);
        return;
      }

      if (msg.type === 'input') {
        player.input = msg.input;
      }
    });

    ws.on('close', () => {
      clientSockets.delete(playerId);
      leaveCurrentRoom(playerId);
    });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);
    app.use('*', async (req, res, next) => {
      if (req.originalUrl.startsWith('/api') || req.originalUrl.startsWith('/ws')) {
        return next();
      }
      try {
        const fs = await import('fs');
        const indexPath = path.resolve(process.cwd(), 'index.html');
        let html = fs.readFileSync(indexPath, 'utf-8');
        html = await vite.transformIndexHtml(req.originalUrl, html);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (e) {
        next(e);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Chaos Blast server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
