const WebSocket = require('ws');

const base = process.argv[2] || 'http://localhost:5000';
const N = Number(process.argv[3]) || 50;
const SECS = Number(process.argv[4]) || 60;
const wsBase = base.replace(/^http/, 'ws');

(async () => {
  const r = await fetch(`${base}/api/matches/demo/balls?since=0`);
  const { balls } = await r.json();
  const since = balls.length ? balls[balls.length - 1].seq : 0;

  const arrivals = new Map(); // seq -> list of arrival timestamps
  let open = 0;
  let resets = 0;

  for (let i = 0; i < N; i++) {
    const ws = new WebSocket(`${wsBase}/ws?matchId=demo&since=${since}`);
    ws.on('open', () => open++);
    ws.on('error', () => {});
    ws.on('message', (raw) => {
      let d;
      try { d = JSON.parse(raw.toString()); } catch { return; }
      if (d.type === 'reset') { resets++; return; }
      if (d.type !== 'ball') return;
      const b = d.ball || d;
      if (!arrivals.has(b.seq)) arrivals.set(b.seq, []);
      arrivals.get(b.seq).push(Date.now());
    });
  }

  await new Promise((res) => setTimeout(res, SECS * 1000));

  let full = 0;
  let worst = 0;
  for (const times of arrivals.values()) {
    if (times.length === open) full++;
    worst = Math.max(worst, Math.max(...times) - Math.min(...times));
  }
  console.log(`clients connected: ${open}/${N}`);
  console.log(`balls seen: ${arrivals.size}, delivered to ALL clients: ${full}`);
  console.log(`worst delivery spread across clients: ${worst} ms`);
  if (resets) console.log(`note: ${resets} reset message(s) seen; demo looped, rerun for a clean result`);
  process.exit(0);
})();