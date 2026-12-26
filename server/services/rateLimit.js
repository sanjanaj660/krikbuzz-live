const hits = new Map();

function allow(key, limit, windowMs, now = Date.now()) {
  const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) { hits.set(key, recent); return false; }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

function _reset() { hits.clear(); }

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > 60000) hits.delete(k);
}, 60000).unref();

module.exports = { allow, _reset };