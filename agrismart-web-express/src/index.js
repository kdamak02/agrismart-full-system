const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/auth.routes');
const farmRoutes = require('./routes/farm.routes');
const irrigationRoutes = require('./routes/irrigation.routes');
const cropRoutes = require('./routes/crop.routes');
const weatherRoutes = require('./routes/weather.routes');
const droneRoutes = require('./routes/drone.routes');
const resourceRoutes = require('./routes/resource.routes');
const diseaseRoutes = require('./routes/disease.routes');
const chatRoutes = require('./routes/chat.routes');
const alertRoutes = require('./routes/alert.routes');
const dashboardRoutes = require('./routes/dashboard.routes');
const assistantRoutes = require('./routes/assistant.routes');
const hardwareRoutes = require('./routes/hardware.routes');
const satelliteRoutes = require('./routes/satellite.routes');
const fertilizerRoutes = require('./routes/fertilizer.routes');
const { openApiSpec, swaggerHtml } = require('./swagger');

const app = express();
const PORT = process.env.PORT || 5000;
const isProduction = process.env.NODE_ENV === 'production';
const envCorsOrigins = String(process.env.CORS_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const devCorsOrigins = isProduction ? [] : ['http://localhost:5173', 'http://localhost:5175'];
const allowedCorsOrigins = [...new Set([...envCorsOrigins, ...devCorsOrigins])];
const corsOptions = allowedCorsOrigins.length
  ? { origin: allowedCorsOrigins, credentials: true }
  : { origin: false };

// Middleware
app.use(cors(corsOptions));
app.use(express.json({ limit: '50mb' }));

// API documentation
app.get('/api/docs.json', (req, res) => {
  res.json(openApiSpec);
});

app.get('/api/docs', (req, res) => {
  res.type('html').send(swaggerHtml());
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/farms', farmRoutes);
app.use('/api/irrigation', irrigationRoutes);
app.use('/api/crops', cropRoutes);
app.use('/api/weather', weatherRoutes);
app.use('/api/drones', droneRoutes);
app.use('/api/resources', resourceRoutes);
app.use('/api/diseases', diseaseRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/alerts', alertRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/assistant', assistantRoutes);
app.use('/api/hardware', hardwareRoutes);
app.use('/api/satellite', satelliteRoutes);
app.use('/api/fertilizer', fertilizerRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.listen(PORT, () => {
  const hostLabel = process.env.HOST || '0.0.0.0';
  console.log(`🌱 AgriSmart API running on http://${hostLabel}:${PORT}`);
});
