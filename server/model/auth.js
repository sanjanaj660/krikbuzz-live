const express = require('express');
const User = require('./User');

const router = express.Router();

router.post('/signup', async (req, res) => {
  try {

    const { email, password, role } = req.body;
    const newUser = new User({ email, password, role });
    await newUser.save();
    res.status(201).send('User registered');
  } catch (error) {
    res.status(400).send(error.message);
  }
});

module.exports = router;