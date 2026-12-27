const dns = require('dns');
dns.setServers(['8.8.8.8', '8.8.4.4']);

require('dotenv').config();

const express = require('express');
const http = require('http');
const path = require('path');
const { attachHub } = require('./ws/hub'); // or './WS/hub' if your folder is uppercase
const mongoose = require('mongoose');
const authRoutes = require('./routes/auth');
const app = express();
const bcrypt = require('bcrypt');
const User = require('./model/User');
const { requireAuth, requireAdmin } = require('./middleware/auth'); 
const matchRoutes = require('./routes/matches');
const { startDemoSimulator } = require('./services/simulator');
const bus = require('./services/bus');
const server = http.createServer(app);
attachHub(server);
const { startCommentary } = require('./services/commentary');


server.listen(process.env.PORT || 5000, () => console.log('Server running'));

app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'client', 'dist')));

async function seedAdmin() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) return;
  const email = ADMIN_EMAIL.toLowerCase();
  if (await User.findOne({ email })) return;
  await User.create({
    name: 'Admin', email,
    password: await bcrypt.hash(ADMIN_PASSWORD, 10),
    role: 'admin',
  });
  console.log('Admin seeded');
}

mongoose.connect(process.env.MONGO_URI)
  .then(async () => { console.log('MongoDB connected'); const { startScoring } = require('./services/predictions'); await seedAdmin(); startScoring(); startCommentary(); startDemoSimulator();})
  .catch((err) => console.error('MongoDB error:', err));

app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.get('/', (req, res) => res.json({ name: 'Krikbuzz Live API', health: '/api/health', demoBalls: '/api/matches/demo/balls?since=0' }));
app.use('/api/auth', authRoutes);
app.use('/api/matches', matchRoutes);
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'server error' });
});
// bus.on('ball', (b) => console.log('ball', b.seq, 'runs', b.runs, b.wicket ? 'WICKET' : ''));


