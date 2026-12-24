const dns = require('dns');
dns.setServers(['8.8.8.8', '8.8.4.4']);

require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const authRoutes = require('./routes/auth');
const app = express();
const bcrypt = require('bcrypt');
const User = require('./model/User');
const { requireAuth, requireAdmin } = require('./middleware/auth'); 

app.use(express.json());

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
  .then(async () => { console.log('MongoDB connected'); await seedAdmin(); })
  .catch((err) => console.error('MongoDB error:', err));

app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.get('/api/me', requireAuth, (req, res) => res.json(req.user));
app.get('/api/admin-test', requireAuth, requireAdmin, (req, res) => res.json({ ok: true }));
app.listen(process.env.PORT || 5000, () => console.log('Server running'));