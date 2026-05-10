const express = require('express');
const router = express.Router();
const prisma = require('../config/db');
const { authenticate } = require('../middleware/auth.middleware');
const fs = require('fs');
const path = require('path');
const Ajv = require('ajv');

// JSON schema for weather model files placed in agrismart-ai/models/Weather latest
const ajv = new Ajv({ allErrors: true, strict: false });
const weatherModelSchema = {
  type: 'object',
  properties: {
    current: {
      type: 'object',
      properties: {
        recordedAt: { type: ['string', 'number'] },
        temperature: { type: 'number' },
        condition: { type: 'string' },
        humidity: { type: 'number' },
        windSpeed: { type: 'number' },
        rainfall: { type: 'number' },
        uvIndex: { type: 'number' }
      },
      required: ['recordedAt', 'temperature', 'condition']
    },
    forecast: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          recordedAt: { type: ['string', 'number'] },
          temperature: { type: 'number' },
          condition: { type: 'string' },
          humidity: { type: 'number' },
          windSpeed: { type: 'number' },
          rainfall: { type: 'number' },
          uvIndex: { type: 'number' }
        },
        required: ['recordedAt', 'temperature', 'condition']
      }
    }
  },
  anyOf: [ { required: ['current'] }, { required: ['forecast'] } ],
  additionalProperties: false
};
const validateWeatherModel = ajv.compile(weatherModelSchema);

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
  71: 'Light snow',
  73: 'Snowy',
  75: 'Heavy snow',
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

async function getWeatherFarm(userId, farmId) {
  if (farmId) {
    return prisma.farm.findFirst({ where: { id: String(farmId), userId } });
  }
  return prisma.farm.findFirst({
    where: { userId, latitude: { not: null }, longitude: { not: null } },
    orderBy: { createdAt: 'asc' },
  });
}

async function fetchLiveWeatherSeries(farm) {
  if (!farm?.latitude || !farm?.longitude) return null;
  const params = new URLSearchParams({
    latitude: String(farm.latitude),
    longitude: String(farm.longitude),
    hourly: 'temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,uv_index,weather_code',
    past_days: '1',
    forecast_days: '2',
    timezone: 'auto',
  });

  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`);
  if (!response.ok) throw new Error(`Live weather failed: ${response.status}`);
  const data = await response.json();
  const hourly = data.hourly || {};
  const times = hourly.time || [];
  if (!times.length) return null;

  const now = Date.now();
  return times
    .map((time, index) => ({
      farmId: farm.id,
      recordedAt: new Date(time).toISOString(),
      temperature: Number(hourly.temperature_2m?.[index] ?? 0),
      humidity: Number(hourly.relative_humidity_2m?.[index] ?? 0),
      rainfall: Number(hourly.precipitation?.[index] ?? 0),
      windSpeed: Number(hourly.wind_speed_10m?.[index] ?? 0),
      uvIndex: Number(hourly.uv_index?.[index] ?? 0),
      condition: weatherCondition(hourly.weather_code?.[index]),
      forecast: new Date(time).getTime() > now,
    }))
    .sort((a, b) => Math.abs(new Date(a.recordedAt).getTime() - now) - Math.abs(new Date(b.recordedAt).getTime() - now));
}

async function fetchLiveForecast(farm) {
  if (!farm?.latitude || !farm?.longitude) return null;
  const params = new URLSearchParams({
    latitude: String(farm.latitude),
    longitude: String(farm.longitude),
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,uv_index_max',
    forecast_days: '10',
    timezone: 'auto',
  });

  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`);
  if (!response.ok) throw new Error(`Live forecast failed: ${response.status}`);
  const data = await response.json();
  const daily = data.daily || {};
  const times = daily.time || [];
  if (!times.length) return null;

  return times.map((time, index) => ({
    farmId: farm.id,
    recordedAt: new Date(time).toISOString(),
    temperature: Number(daily.temperature_2m_max?.[index] ?? daily.temperature_2m_min?.[index] ?? 0),
    humidity: 0,
    rainfall: Number(daily.precipitation_sum?.[index] ?? 0),
    windSpeed: Number(daily.wind_speed_10m_max?.[index] ?? 0),
    uvIndex: Number(daily.uv_index_max?.[index] ?? 0),
    condition: weatherCondition(daily.weather_code?.[index]),
    forecast: true,
  }));
}

// GET /api/weather?farmId=
router.get('/', async (req, res) => {
  try {
    const { farmId, model } = req.query;

    // If a model filename is provided and exists under agrismart-ai/models/Weather latest,
    // try to read it and return its contents (useful for model-driven demo JSON files).
    if (model) {
      const modelsDir = path.resolve(__dirname, '../../agrismart-ai/models/Weather latest');
      const modelPath = path.join(modelsDir, model);
      if (fs.existsSync(modelPath)) {
        try {
          const raw = fs.readFileSync(modelPath, 'utf8');
          const parsed = JSON.parse(raw);

          // validate against schema
          const ok = validateWeatherModel(parsed);
          if (!ok) {
            return res.status(400).json({ error: 'Weather model validation failed', details: validateWeatherModel.errors });
          }

          // If parsed is an object with 'current' or 'weather' keys try to return those,
          // else return the whole parsed content.
          if (parsed.current) return res.json(parsed.current);
          if (parsed.weather) return res.json(parsed.weather);
          return res.json(parsed);
        } catch (e) {
          return res.status(400).json({ error: 'Invalid weather model file', details: e.message });
        }
      }
    }

    try {
      const farm = await getWeatherFarm(req.user.id, farmId);
      const live = await fetchLiveWeatherSeries(farm);
      if (live?.length) {
        return res.json(live.slice(0, 48));
      }
    } catch (liveErr) {
      console.warn('Live weather fallback to DB:', liveErr.message);
    }

    const weather = await prisma.weatherData.findMany({
      where: farmId
        ? { farmId, forecast: false }
        : { farm: { userId: req.user.id }, forecast: false },
      orderBy: { recordedAt: 'desc' },
      take: 48
    });

    res.json(weather);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/weather/forecast?farmId=
router.get('/forecast', async (req, res) => {
  try {
    const { farmId, model } = req.query;

    // If model file exists and contains forecast data, return it.
    if (model) {
      const modelsDir = path.resolve(__dirname, '../../agrismart-ai/models/Weather latest');
      const modelPath = path.join(modelsDir, model);
      if (fs.existsSync(modelPath)) {
        try {
          const raw = fs.readFileSync(modelPath, 'utf8');
          const parsed = JSON.parse(raw);

          // validate parsed model
          const ok = validateWeatherModel(parsed);
          if (!ok) {
            return res.status(400).json({ error: 'Weather model validation failed', details: validateWeatherModel.errors });
          }

          if (parsed.forecast) return res.json(parsed.forecast);
          if (Array.isArray(parsed)) return res.json(parsed);
        } catch (e) {
          return res.status(400).json({ error: 'Invalid weather model file', details: e.message });
        }
      }
    }

    try {
      const farm = await getWeatherFarm(req.user.id, farmId);
      const live = await fetchLiveForecast(farm);
      if (live?.length) {
        return res.json(live);
      }
    } catch (liveErr) {
      console.warn('Live weather forecast fallback to DB:', liveErr.message);
    }

    const forecast = await prisma.weatherData.findMany({
      where: farmId
        ? { farmId, forecast: true }
        : { farm: { userId: req.user.id }, forecast: true },
      orderBy: { recordedAt: 'asc' },
      take: 10
    });

    res.json(forecast);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/weather/alerts
router.get('/alerts', async (req, res) => {
  try {
    const alerts = await prisma.climateAlert.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    const latestByType = [];
    const seenTypes = new Set();
    for (const alert of alerts) {
      if (seenTypes.has(alert.type)) continue;
      seenTypes.add(alert.type);
      latestByType.push(alert);
    }

    res.json(latestByType);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;

// GET /api/weather/models - list available weather model files
router.get('/models/list', async (req, res) => {
  try {
    // folder relative to repo root: agrismart-ai/models/Weather latest
    const modelsDir = path.resolve(__dirname, '../../agrismart-ai/models/Weather latest');
    if (!fs.existsSync(modelsDir)) return res.json([]);

    const files = fs.readdirSync(modelsDir).filter((f) => {
      const stat = fs.statSync(path.join(modelsDir, f));
      return stat.isFile();
    }).map((f) => {
      const full = path.join(modelsDir, f);
      const stat = fs.statSync(full);
      return { name: f, size: stat.size, mtime: stat.mtime.getTime() };
    });

    res.json(files);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
