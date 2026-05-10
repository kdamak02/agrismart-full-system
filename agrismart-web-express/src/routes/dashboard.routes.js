const express = require('express');
const router = express.Router();
const prisma = require('../config/db');
const { authenticate } = require('../middleware/auth.middleware');
const fs = require('fs');
const path = require('path');

router.use(authenticate);

const WEATHER_CODE_LABELS = {
  0: 'Sunny',
  1: 'Mostly sunny',
  2: 'Partly cloudy',
  3: 'Cloudy',
  45: 'Foggy',
  48: 'Foggy',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Heavy drizzle',
  61: 'Light rain',
  63: 'Rainy',
  65: 'Heavy rain',
  80: 'Rainy',
  81: 'Rainy',
  82: 'Heavy rain',
  95: 'Stormy',
  96: 'Stormy',
  99: 'Stormy',
};

function weatherCondition(code) {
  return WEATHER_CODE_LABELS[Number(code)] || 'Partly cloudy';
}

async function getLiveCurrentWeather(userId, farmId = null) {
  const farm = await prisma.farm.findFirst({
    where: {
      userId,
      ...(farmId ? { id: String(farmId) } : {}),
      latitude: { not: null },
      longitude: { not: null },
    },
    orderBy: { createdAt: 'asc' },
  });
  if (!farm?.latitude || !farm?.longitude) return null;

  const params = new URLSearchParams({
    latitude: String(farm.latitude),
    longitude: String(farm.longitude),
    current: 'temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,uv_index,weather_code',
    timezone: 'auto',
  });

  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`);
  if (!response.ok) throw new Error(`Live weather failed: ${response.status}`);
  const data = await response.json();
  const current = data.current || {};

  return {
    farmId: farm.id,
    recordedAt: current.time ? new Date(current.time).toISOString() : new Date().toISOString(),
    temperature: Number(current.temperature_2m ?? 0),
    humidity: Number(current.relative_humidity_2m ?? 0),
    rainfall: Number(current.precipitation ?? 0),
    windSpeed: Number(current.wind_speed_10m ?? 0),
    uvIndex: Number(current.uv_index ?? 0),
    condition: weatherCondition(current.weather_code),
    forecast: false,
    source: 'live',
  };
}

// GET /api/dashboard/stats
router.get('/stats', async (req, res) => {
  try {
    const userId = req.user.id;
    const { model, farmId } = req.query;

    const [farms, fields, sensors, zones, alerts, detections, flights, resources, resourceBreakdown] =
      await Promise.all([
        prisma.farm.count({ where: { userId } }),
        prisma.field.count({ where: { farm: { userId } } }),
        prisma.sensor.count({ where: { farm: { userId } } }),
        prisma.irrigationZone.count({ where: { farm: { userId } } }),
        prisma.alert.count({ where: { userId, isRead: false } }),
        prisma.diseaseDetection.count({ where: { userId } }),
        prisma.droneFlight.count({ where: { farm: { userId } } }),
        prisma.resourceUsage.aggregate({
          where: { farm: { userId } },
          _sum: { totalCost: true }
        }),
        prisma.resourceUsage.findMany({
          where: { farm: { userId } },
          select: { type: true, totalCost: true },
        })
      ]);

    const resourceCostBreakdown = resourceBreakdown.reduce((acc, row) => {
      if (!acc[row.type]) {
        acc[row.type] = { type: row.type, totalCost: 0 };
      }
      acc[row.type].totalCost += row.totalCost || 0;
      return acc;
    }, {});

    // Get latest weather
    let latestWeather = null;
    if (model) {
      try {
        const modelsDir = path.resolve(__dirname, '../../agrismart-ai/models/Weather latest');
        const modelPath = path.join(modelsDir, model);
        if (fs.existsSync(modelPath)) {
          const raw = fs.readFileSync(modelPath, 'utf8');
          const parsed = JSON.parse(raw);
          if (parsed.current) latestWeather = parsed.current;
          else if (Array.isArray(parsed) && parsed.length > 0) latestWeather = parsed[0];
          else if (parsed.weather && parsed.weather.length > 0) latestWeather = parsed.weather[0];
        }
      } catch (e) {
        // ignore and fallback to DB
      }
    }

    if (!latestWeather) {
      try {
        latestWeather = await getLiveCurrentWeather(userId, farmId);
      } catch (liveErr) {
        console.warn('Live dashboard weather fallback to DB:', liveErr.message);
      }
    }

    if (!latestWeather) {
      latestWeather = await prisma.weatherData.findFirst({
        where: farmId ? { farmId: String(farmId), farm: { userId }, forecast: false } : { farm: { userId }, forecast: false },
        orderBy: { recordedAt: 'desc' }
      });
    }

    // Get active irrigation zones
    const activeZones = await prisma.irrigationZone.count({
      where: { farm: { userId }, status: 'ACTIVE' }
    });

    // Water usage today
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const waterToday = await prisma.irrigationLog.aggregate({
      where: {
        zone: { farm: { userId } },
        startedAt: { gte: todayStart }
      },
      _sum: { waterUsed: true }
    });

    res.json({
      farms,
      fields,
      sensors,
      irrigationZones: zones,
      activeIrrigationZones: activeZones,
      unreadAlerts: alerts,
      diseaseDetections: detections,
      droneFlights: flights,
      totalResourceCost: resources._sum.totalCost || 0,
      resourceCostBreakdown: Object.values(resourceCostBreakdown),
      waterUsedToday: waterToday._sum.waterUsed || 0,
      latestWeather
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/dashboard/activity
router.get('/activity', async (req, res) => {
  try {
    const userId = req.user.id;

    const [recentAlerts, recentDetections, recentLogs] = await Promise.all([
      prisma.alert.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 5
      }),
      prisma.diseaseDetection.findMany({
        where: { userId },
        orderBy: { detectedAt: 'desc' },
        take: 5
      }),
      prisma.irrigationLog.findMany({
        where: { zone: { farm: { userId } } },
        include: { zone: { select: { name: true } } },
        orderBy: { startedAt: 'desc' },
        take: 5
      })
    ]);

    res.json({ recentAlerts, recentDetections, recentLogs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
