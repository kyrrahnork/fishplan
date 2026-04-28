require('dotenv').config({ path: require('path').resolve(__dirname, '..', '.env'), override: true });
const express = require('express');
const cors = require('cors');
const path = require('path');

const tripRoutes = require('./routes/tripRoutes');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Serve static files from the client directory
app.use(express.static(path.join(__dirname, 'client')));

// Routes
app.use('/api', tripRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.listen(PORT, () => {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  console.log(`Fishing Trip Planner server running on port ${PORT}`);
  console.log(`API Key loaded: ${key ? key.substring(0, 8) + '...' + key.substring(key.length - 4) : 'NOT SET'}`);
  console.log(`API Key length: ${key ? key.length : 0}`);
});

module.exports = app;
