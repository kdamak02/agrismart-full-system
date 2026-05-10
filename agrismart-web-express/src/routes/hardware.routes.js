/**
 * Hardware Simulation Routes
 * Full-project simulation: sensors, weather, irrigation, drones, resources,
 * diseases, alerts — all updated on a 5-second tick and streamed via SSE.
 */
const express = require('express');
const router = express.Router();
const prisma = require('../config/db');
const { authenticate } = require('../middleware/auth.middleware');

router.use(authenticate);

/* ═══════════════════════════════════════════════════════════
   STATE & CONFIG
   ═══════════════════════════════════════════════════════════ */
const simulations = new Map(); // userId → { interval, sseClients[], running, tickNum }
const corsOrigins = String(process.env.CORS_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

function resolveCorsOrigin(requestOrigin) {
  if (!corsOrigins.length) return '';
  if (requestOrigin && corsOrigins.includes(requestOrigin)) return requestOrigin;
  return corsOrigins[0];
}

const SENSOR_CONFIGS = {
  SOIL_MOISTURE: { min: 15, max: 85, unit: '%', drift: 3 },
  TEMPERATURE:   { min: 18, max: 45, unit: '°C', drift: 1.5 },
  HUMIDITY:      { min: 30, max: 95, unit: '%', drift: 4 },
  RAINFALL:      { min: 0, max: 30, unit: 'mm', drift: 2 },
  WIND_SPEED:    { min: 0, max: 40, unit: 'km/h', drift: 5 },
  SOIL_PH:       { min: 5.5, max: 8.5, unit: 'pH', drift: 0.2 },
  LIGHT:         { min: 100, max: 1200, unit: 'lux', drift: 80 },
};

const WEATHER_CONDITIONS = ['Sunny', 'Partly Cloudy', 'Cloudy', 'Rainy', 'Windy', 'Clear', 'Overcast', 'Thunderstorm'];
const DISEASE_NAMES = ['Leaf Blight', 'Powdery Mildew', 'Root Rot', 'Bacterial Wilt', 'Leaf Spot', 'Rust', 'Anthracnose'];
const DISEASE_CROPS = ['wheat', 'olive', 'tomato', 'citrus', 'pepper', 'date_palm'];
const ANOMALY_TYPES = ['PEST_INFESTATION', 'WATER_STRESS', 'NUTRIENT_DEFICIENCY', 'WEED_GROWTH', 'DISEASE_SPOT', 'SOIL_EROSION'];
const RESOURCE_TYPES = ['FERTILIZER', 'PESTICIDE', 'WATER', 'FUEL', 'LABOR', 'SEED'];
const ALERT_TYPES = ['IRRIGATION', 'WEATHER', 'DISEASE', 'SYSTEM', 'RESOURCE'];
const CLIMATE_ALERT_COOLDOWN_MS = 20 * 60 * 1000;
const WEATHER_ALERT_COOLDOWN_MS = 10 * 60 * 1000;

function clamp(val, min, max) { return Math.max(min, Math.min(max, val)); }
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function rand(min, max) { return min + Math.random() * (max - min); }

function simulateSensorValue(current, config) {
  const delta = (Math.random() - 0.45) * config.drift;
  return clamp(parseFloat((current + delta).toFixed(2)), config.min, config.max);
}

/* ═══════════════════════════════════════════════════════════
   SIMULATION TICK — the core logic for ALL sections
   ═══════════════════════════════════════════════════════════ */
async function simulationTick(userId, sim) {
  try {
    sim.tickNum = (sim.tickNum || 0) + 1;
    const farms = await prisma.farm.findMany({ where: { userId }, select: { id: true, latitude: true, longitude: true } });
    if (farms.length === 0) return;
    const farmIds = farms.map((f) => f.id);
    const farmId = farms[0].id;

    const updates = [];

    /* ── 1. SENSORS ──────────────────────────────────── */
    const currentSensors = await prisma.sensor.findMany({
      where: { farmId: { in: farmIds } },
      include: { zone: true },
    });

    let latestTemp = 28, latestHumidity = 55, latestRainfall = 0, latestWindSpeed = 10;

    for (const sensor of currentSensors) {
      const config = SENSOR_CONFIGS[sensor.type] || SENSOR_CONFIGS.TEMPERATURE;
      const newValue = simulateSensorValue(sensor.value, config);
      const batteryDrain = parseFloat((sensor.batteryLevel - Math.random() * 0.1).toFixed(2));

      if (sensor.type === 'TEMPERATURE') latestTemp = newValue;
      if (sensor.type === 'HUMIDITY') latestHumidity = newValue;
      if (sensor.type === 'RAINFALL') latestRainfall = newValue;
      if (sensor.type === 'WIND_SPEED') latestWindSpeed = newValue;

      updates.push(
        prisma.sensor.update({
          where: { id: sensor.id },
          data: { value: newValue, batteryLevel: Math.max(0, batteryDrain), lastReading: new Date() },
        })
      );

      if (sensor.type === 'SOIL_MOISTURE' && sensor.zoneId) {
        updates.push(prisma.irrigationZone.update({ where: { id: sensor.zoneId }, data: { soilMoisture: newValue } }));

        if (newValue < 30 && sensor.zone?.isAutoMode && sensor.zone?.status === 'IDLE') {
          updates.push(prisma.irrigationZone.update({ where: { id: sensor.zoneId }, data: { status: 'ACTIVE', waterUsageToday: { increment: 2.5 } } }));
          updates.push(prisma.irrigationLog.create({
            data: { zoneId: sensor.zoneId, duration: 15, waterUsed: 2.5, startedAt: new Date(), triggeredBy: 'AUTO_SIM' },
          }));
        }
        if (newValue > 70 && sensor.zone?.status === 'ACTIVE') {
          updates.push(prisma.irrigationZone.update({ where: { id: sensor.zoneId }, data: { status: 'IDLE' } }));
        }
      }
    }

    /* ── 2. WEATHER DATA (every tick) ────────────────── */
    const condition = latestRainfall > 10 ? 'Rainy' : latestTemp > 38 ? 'Sunny' : latestWindSpeed > 25 ? 'Windy' : pick(WEATHER_CONDITIONS);
    updates.push(prisma.weatherData.create({
      data: {
        farmId,
        temperature: parseFloat(latestTemp.toFixed(1)),
        humidity: parseFloat(latestHumidity.toFixed(0)),
        rainfall: parseFloat(latestRainfall.toFixed(1)),
        windSpeed: parseFloat(latestWindSpeed.toFixed(1)),
        uvIndex: parseFloat(rand(1, 11).toFixed(1)),
        condition,
        forecast: false,
        recordedAt: new Date(),
      },
    }));

    if (sim.tickNum % 3 === 0) {
      const forecastDate = new Date();
      forecastDate.setDate(forecastDate.getDate() + Math.ceil(sim.tickNum / 3));
      updates.push(prisma.weatherData.create({
        data: {
          farmId,
          temperature: parseFloat(rand(18, 42).toFixed(1)),
          humidity: parseFloat(rand(30, 90).toFixed(0)),
          rainfall: parseFloat(rand(0, 25).toFixed(1)),
          windSpeed: parseFloat(rand(0, 35).toFixed(1)),
          uvIndex: parseFloat(rand(1, 11).toFixed(1)),
          condition: pick(WEATHER_CONDITIONS),
          forecast: true,
          recordedAt: forecastDate,
        },
      }));
    }

    /* ── 3. CLIMATE ALERTS (every 5th tick) ──────────── */
    if (sim.tickNum % 5 === 0) {
      const alertTypes = ['DROUGHT', 'FLOOD', 'FROST', 'HEATWAVE', 'STORM', 'WIND'];
      const severities = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
      const type = latestTemp > 38 ? 'HEATWAVE' : latestRainfall > 15 ? 'FLOOD' : latestWindSpeed > 30 ? 'STORM' : pick(alertTypes);
      const climateCooldownStart = new Date(Date.now() - CLIMATE_ALERT_COOLDOWN_MS);
      const existingClimateAlert = await prisma.climateAlert.findFirst({
        where: {
          type,
          region: 'Simulation Zone',
          isActive: true,
          createdAt: { gte: climateCooldownStart },
        },
      });

      if (!existingClimateAlert) {
        updates.push(prisma.climateAlert.create({
          data: {
            type,
            severity: latestTemp > 40 || latestRainfall > 20 ? 'HIGH' : pick(severities),
            title: `${type.charAt(0) + type.slice(1).toLowerCase()} Alert`,
            description: `Simulated ${type.toLowerCase()} condition detected. Temperature: ${latestTemp.toFixed(1)}°C, Rainfall: ${latestRainfall.toFixed(1)}mm`,
            region: 'Simulation Zone',
            startDate: new Date(),
            isActive: true,
          },
        }));
      }
    }

    /* ── 4. DRONE FLIGHTS (every 4th tick) ───────────── */
    if (sim.tickNum % 4 === 0) {
      const droneNames = ['AgriDrone-X1', 'AgriDrone-X2', 'SkyScout-Pro', 'CropEye-3000'];
      const flight = await prisma.droneFlight.create({
        data: {
          farmId,
          droneName: pick(droneNames),
          status: 'COMPLETED',
          startTime: new Date(Date.now() - 30 * 60000),
          endTime: new Date(),
          altitude: parseFloat(rand(30, 120).toFixed(0)),
          areaCovered: parseFloat(rand(5, 50).toFixed(1)),
          batteryStart: parseFloat(rand(80, 100).toFixed(0)),
          batteryEnd: parseFloat(rand(20, 60).toFixed(0)),
        },
      });

      const anomalyCount = Math.random() > 0.5 ? 2 : 1;
      for (let i = 0; i < anomalyCount; i++) {
        const farm = farms[0];
        updates.push(prisma.droneAnomaly.create({
          data: {
            flightId: flight.id,
            type: pick(ANOMALY_TYPES),
            severity: pick(['LOW', 'MEDIUM', 'HIGH']),
            latitude: (farm.latitude || 36.8) + rand(-0.01, 0.01),
            longitude: (farm.longitude || 10.18) + rand(-0.01, 0.01),
            description: `Simulated anomaly detected by ${flight.droneName} at altitude ${flight.altitude}m`,
          },
        }));
      }
    }

    /* ── 5. RESOURCE USAGE (every 3rd tick) ──────────── */
    if (sim.tickNum % 3 === 0) {
      const type = pick(RESOURCE_TYPES);
      const resourceNames = {
        FERTILIZER: ['NPK 15-15-15', 'Urea 46%', 'DAP Fertilizer'],
        PESTICIDE: ['Chlorpyrifos', 'Imidacloprid', 'Mancozeb'],
        WATER: ['Drip Irrigation', 'Sprinkler System'],
        FUEL: ['Diesel', 'Gasoline'],
        LABOR: ['Field Workers', 'Harvesting Team'],
        SEED: ['Wheat Seeds', 'Tomato Seeds', 'Olive Seedlings'],
      };
      const name = pick(resourceNames[type] || ['Generic Resource']);
      const quantity = parseFloat(rand(5, 200).toFixed(1));
      const costPerUnit = parseFloat(rand(1, 50).toFixed(2));
      updates.push(prisma.resourceUsage.create({
        data: {
          farmId,
          type,
          name,
          quantity,
          unit: type === 'WATER' ? 'L' : type === 'FUEL' ? 'L' : type === 'LABOR' ? 'hours' : 'kg',
          costPerUnit,
          totalCost: parseFloat((quantity * costPerUnit).toFixed(2)),
          appliedDate: new Date(),
        },
      }));
    }

    /* ── 6. DISEASE DETECTIONS (every 6th tick) ──────── */
    if (sim.tickNum % 6 === 0) {
      const fields = await prisma.field.findMany({ where: { farmId: { in: farmIds } }, take: 5 });
      if (fields.length > 0) {
        const field = pick(fields);
        const disease = pick(DISEASE_NAMES);
        const severity = pick(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
        updates.push(prisma.diseaseDetection.create({
          data: {
            userId,
            fieldId: field.id,
            cropType: field.cropType || pick(DISEASE_CROPS),
            diseaseName: disease,
            confidence: parseFloat(rand(0.6, 0.98).toFixed(2)),
            severity,
            description: `Simulated ${disease.toLowerCase()} detected on ${field.name}. Severity: ${severity}`,
            treatment: `Apply fungicide treatment and monitor ${field.name} for ${disease.toLowerCase()} progression.`,
            isPrediction: Math.random() > 0.7,
          },
        }));
      }
    }

    /* ── 7. GENERAL ALERTS (every 2nd tick) ──────────── */
    if (sim.tickNum % 2 === 0) {
      const alertType = pick(ALERT_TYPES);
      const alertTitles = {
        IRRIGATION: ['Low soil moisture detected', 'Irrigation cycle completed', 'Water pressure anomaly', 'Zone moisture optimal'],
        WEATHER: ['High temperature warning', 'Rain expected in 2 hours', 'Wind speed increasing', 'UV index very high'],
        DISEASE: ['Potential disease detected', 'Crop health check recommended', 'Leaf discoloration found', 'Pest activity detected'],
        SYSTEM: ['Sensor battery low', 'Data sync completed', 'Calibration needed', 'New firmware available'],
        RESOURCE: ['Fertilizer stock low', 'Water usage above target', 'Cost threshold reached', 'Supply delivery scheduled'],
      };
      const title = pick(alertTitles[alertType] || ['Simulation alert']);
      const priority = pick(['INFO', 'WARNING', 'ERROR', 'CRITICAL']);
      const severityMap = { INFO: 'LOW', WARNING: 'MEDIUM', ERROR: 'HIGH', CRITICAL: 'CRITICAL' };

      let shouldCreateAlert = true;
      if (alertType === 'WEATHER') {
        const weatherCooldownStart = new Date(Date.now() - WEATHER_ALERT_COOLDOWN_MS);
        const existingWeatherAlert = await prisma.alert.findFirst({
          where: {
            userId,
            type: 'WEATHER',
            title,
            createdAt: { gte: weatherCooldownStart },
          },
        });
        shouldCreateAlert = !existingWeatherAlert;
      }

      if (shouldCreateAlert) {
        updates.push(prisma.alert.create({
          data: {
            userId,
            type: alertType,
            title,
            message: `[SIM] ${title} — simulated at tick #${sim.tickNum}`,
            isRead: false,
            priority: severityMap[priority] || 'MEDIUM',
          },
        }));
      }
    }

    /* ── Execute all updates ─────────────────────────── */
    await Promise.all(updates);

    /* ── Fetch updated data for SSE push ─────────────── */
    const [updatedSensors, updatedZones] = await Promise.all([
      prisma.sensor.findMany({
        where: { farm: { userId } },
        include: { zone: { select: { name: true, status: true, soilMoisture: true, targetMoisture: true, isAutoMode: true, waterUsageToday: true } } },
        orderBy: { type: 'asc' },
      }),
      prisma.irrigationZone.findMany({
        where: { farm: { userId } },
        include: { sensors: true },
      }),
    ]);

    const event = {
      timestamp: new Date().toISOString(),
      tickNum: sim.tickNum,
      sensors: updatedSensors,
      zones: updatedZones,
    };

    sim.sseClients = sim.sseClients.filter((c) => !c.destroyed);
    sim.sseClients.forEach((client) => {
      client.write(`data: ${JSON.stringify(event)}\n\n`);
    });
  } catch (err) {
    console.error('Simulation tick error:', err.message);
  }
}

/* ═══════════════════════════════════════════════════════════
   GET /api/hardware/status
   ═══════════════════════════════════════════════════════════ */
router.get('/status', async (req, res) => {
  try {
    const sim = simulations.get(req.user.id);
    const sensors = await prisma.sensor.findMany({
      where: { farm: { userId: req.user.id } },
      include: { zone: { select: { name: true, status: true, soilMoisture: true } } },
      orderBy: { type: 'asc' },
    });
    const zones = await prisma.irrigationZone.findMany({
      where: { farm: { userId: req.user.id } },
      include: { sensors: true, _count: { select: { irrigationLogs: true } } },
    });
    res.json({
      running: sim?.running || false,
      interval: 5,
      tickNum: sim?.tickNum || 0,
      sensorCount: sensors.length,
      zoneCount: zones.length,
      sensors,
      zones,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ═══════════════════════════════════════════════════════════
   POST /api/hardware/start
   ═══════════════════════════════════════════════════════════ */
router.post('/start', async (req, res) => {
  try {
    const userId = req.user.id;
    let sim = simulations.get(userId);
    if (sim?.running) return res.json({ message: 'Simulation already running' });

    if (!sim) sim = { interval: null, sseClients: [], running: false, tickNum: 0 };

    const sensorCount = await prisma.sensor.count({ where: { farm: { userId } } });
    if (sensorCount === 0) return res.status(400).json({ error: 'No sensors found. Seed data first.' });

    await prisma.sensor.updateMany({ where: { farm: { userId } }, data: { isOnline: true } });

    sim.interval = setInterval(() => simulationTick(userId, sim), 5000);
    sim.running = true;
    sim.tickNum = 0;
    simulations.set(userId, sim);

    // Run first tick immediately
    simulationTick(userId, sim);

    res.json({ message: 'Simulation started', interval: 5 });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ═══════════════════════════════════════════════════════════
   POST /api/hardware/stop
   ═══════════════════════════════════════════════════════════ */
router.post('/stop', async (req, res) => {
  try {
    const sim = simulations.get(req.user.id);
    if (sim) {
      clearInterval(sim.interval);
      sim.running = false;
      sim.sseClients.forEach((c) => {
        c.write(`data: ${JSON.stringify({ type: 'stopped' })}\n\n`);
      });
    }
    res.json({ message: 'Simulation stopped' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ═══════════════════════════════════════════════════════════
   GET /api/hardware/events — SSE stream
   ═══════════════════════════════════════════════════════════ */
router.get('/events', (req, res) => {
  const allowedOrigin = resolveCorsOrigin(req.headers.origin);
  const headers = {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  };
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
  }
  res.writeHead(200, headers);
  res.write(`data: ${JSON.stringify({ type: 'connected' })}\n\n`);

  let sim = simulations.get(req.user.id);
  if (!sim) {
    sim = { interval: null, sseClients: [], running: false, tickNum: 0 };
    simulations.set(req.user.id, sim);
  }
  sim.sseClients.push(res);

  req.on('close', () => {
    sim.sseClients = sim.sseClients.filter((c) => c !== res);
  });
});

module.exports = router;
