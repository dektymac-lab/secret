const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const crypto = require('crypto');
const path = require('path');

const app = express();
const server = http.createServer(app);
const publicDir = path.join(__dirname, 'public');
app.use(express.static(publicDir, { extensions: ['html'] }));
app.get('/health', (_req, res) => res.status(200).json({ ok: true, service: 'gray-sector-matchmaker' }));

const wss = new WebSocket.Server({ server, path: '/matchmaking', maxPayload: 4096 });
let waiting = null;
const clients = new Set();

function send(ws, payload) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
}
function clearWaiting(ws) {
  if (waiting === ws) waiting = null;
  ws.queued = false;
}
function detachPair(ws, notify = true) {
  const other = ws.partner;
  ws.partner = null;
  if (other && other.partner === ws) {
    other.partner = null;
    if (notify) send(other, { type: 'opponent_left' });
  }
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.queued = false;
  ws.peerId = null;
  ws.partner = null;
  clients.add(ws);
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('error', (err) => console.error('matchmaking socket error:', err.message));

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { send(ws, { type: 'error', message: 'Некорректный запрос.' }); return; }
    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'queue') {
      const peerId = typeof msg.peerId === 'string' ? msg.peerId.trim() : '';
      if (peerId.length < 3 || peerId.length > 100 || !/^[a-zA-Z0-9_-]+$/.test(peerId)) {
        send(ws, { type: 'error', message: 'Не удалось создать сетевой профиль игрока.' });
        return;
      }
      if (ws.partner) { send(ws, { type: 'error', message: 'Ты уже находишься в матче.' }); return; }
      if (ws.queued) { send(ws, { type: 'queued' }); return; }
      ws.peerId = peerId;
      ws.queued = true;

      if (!waiting || waiting.readyState !== WebSocket.OPEN || waiting === ws || !waiting.queued) {
        waiting = ws;
        send(ws, { type: 'queued' });
        return;
      }

      const host = waiting;
      const guest = ws;
      waiting = null;
      host.queued = false;
      guest.queued = false;
      const matchId = crypto.randomUUID();
      host.partner = guest;
      guest.partner = host;
      // Host is the first player in queue; the guest connects to the host's PeerJS ID.
      send(host, { type: 'matched', role: 'host', peerId: guest.peerId, matchId });
      send(guest, { type: 'matched', role: 'guest', peerId: host.peerId, matchId });
      console.log(`match ${matchId}: paired two players`);
      return;
    }

    if (msg.type === 'cancel') {
      clearWaiting(ws);
      if (waiting === null) waiting = null;
      send(ws, { type: 'cancelled' });
      return;
    }

    if (msg.type === 'leave') {
      clearWaiting(ws);
      detachPair(ws, true);
      return;
    }
  });

  ws.on('close', () => {
    clearWaiting(ws);
    detachPair(ws, true);
    clients.delete(ws);
  });
});

// Keepalive for long matchmaking waits and active 1v1 sessions.
const heartbeat = setInterval(() => {
  for (const ws of clients) {
    if (ws.isAlive === false) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 25000);
wss.on('close', () => clearInterval(heartbeat));

const port = Number(process.env.PORT || 10000);
server.listen(port, '0.0.0.0', () => console.log(`GRAY SECTOR matchmaking listening on ${port}`));

function shutdown() {
  clearInterval(heartbeat);
  for (const ws of clients) {
    send(ws, { type: 'error', message: 'Сервер обновляется. Повтори поиск через несколько секунд.' });
    try { ws.close(1012, 'server restart'); } catch {}
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 25000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
