const { WebSocketServer } = require('ws');
const Ball = require('../model/Ball');
const Match = require('../model/Match');
const bus = require('../services/bus');
const interest = require('../services/interest');
const rooms = new Map();

function send(ws, obj) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj));
}

function deliver(ws, msg) {
  if (ws.buffer) { ws.buffer.push(msg); return; }
  if (msg.type === 'ball') {
    if (msg.seq <= ws.lastSent) return;
    ws.lastSent = msg.seq;
  }
  send(ws, msg);
}

function broadcast(matchId, msg) {
  const room = rooms.get(matchId);
  if (!room) return;
  for (const ws of room) deliver(ws, msg);
}

function attachHub(server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', async (ws, req) => {
    const url = new URL(req.url, 'http://localhost');
    const matchId = url.searchParams.get('matchId');
    let since = parseInt(url.searchParams.get('since'), 10) || 0;

    const match = matchId && await Match.findById(matchId).lean();
    if (!match) return ws.close(1008, 'unknown match');

    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('error', () => {});

    ws.buffer = [];
    ws.lastSent = 0;
    if (!rooms.has(matchId)) rooms.set(matchId, new Set());
    rooms.get(matchId).add(ws);
    interest.connect(matchId);
    ws.on('close', () => { rooms.get(matchId)?.delete(ws); interest.disconnect(matchId); });
    if (since > match.lastSeq) {
      send(ws, { type: 'reset', matchId });
      since = 0;
    }

    try {
      const missed = await Ball.find({ matchId, seq: { $gt: since } }).sort({ seq: 1 }).lean();
      ws.lastSent = since;
      for (const b of missed) { send(ws, { type: 'ball', ...b }); ws.lastSent = b.seq; }
    } catch (e) {
      console.error('replay failed', e.message);
    }

    const pending = ws.buffer;
    ws.buffer = null;
    for (const msg of pending) deliver(ws, msg);
  });

  setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false;
      ws.ping();
    }
  }, 30000);

  bus.on('ball', (b) => broadcast(b.matchId, { type: 'ball', ...b }));
  bus.on('reset', ({ matchId }) => broadcast(matchId, { type: 'reset', matchId }));
  bus.on('innings_end', (e) => broadcast(e.matchId, { type: 'innings_end', ...e }));
  bus.on('leaderboard', ({ matchId }) => broadcast(matchId, { type: 'leaderboard', matchId }));
    bus.on('chat', (m) => broadcast(m.matchId, { type: 'chat', ...m }));
  bus.on('commentary', (c) => broadcast(c.matchId, { type: 'commentary', ...c }));
}

module.exports = { attachHub };