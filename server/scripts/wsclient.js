const WebSocket = require('ws');
const since = process.argv[2] || 0;
const ws = new WebSocket(`ws://localhost:5000/ws?matchId=demo&since=${since}`);
ws.on('message', (m) => { const d = JSON.parse(m); if (d.type !== 'ball') console.log(d.type, d.seq ?? '', d.source ?? '', d.text ?? ''); });