const counts = new Map();
const touched = new Map();

module.exports = {
  connect(id) { counts.set(id, (counts.get(id) || 0) + 1); },
  disconnect(id) { counts.set(id, Math.max(0, (counts.get(id) || 1) - 1)); },
  touch(id) { touched.set(id, Date.now()); },
  isActive(id) { return (counts.get(id) || 0) > 0 || Date.now() - (touched.get(id) || 0) < 120000; },
};
