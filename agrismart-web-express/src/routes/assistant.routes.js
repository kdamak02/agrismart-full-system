/**
 * Assistant API Routes
 * Handles: RAG chat, voice transcription, OCR, TTS, knowledge base management
 */
const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const prisma = require('../config/db');
const { authenticate } = require('../middleware/auth.middleware');
const { ragChat, getFarmContext } = require('../ai/rag');
const { transcribeAudio } = require('../ai/voice');
const { extractText, parseSoilReport } = require('../ai/ocr');
const { seedKnowledgeBase, ingestDocument } = require('../ai/knowledgeBase');
const { getStats } = require('../ai/vectorStore');

const isProduction = process.env.NODE_ENV === 'production';
const AI_INFERENCE_URL = process.env.AI_INFERENCE_URL || (isProduction ? '' : 'http://127.0.0.1:8000');
const COW_VIDEO_OUTPUT_DIR = path.join(__dirname, '../../../agrismart-ai/outputs/videos');

// Public route for serving video files (must be before authenticate middleware)
router.get('/cow-video/media/:fileName', (req, res) => {
  try {
    const requested = String(req.params.fileName || '').trim();
    if (!requested) return res.status(400).json({ error: 'fileName is required' });

    const safeFileName = path.basename(decodeURIComponent(requested));
    const fullPath = path.resolve(COW_VIDEO_OUTPUT_DIR, safeFileName);
    const expectedRoot = path.resolve(COW_VIDEO_OUTPUT_DIR);

    if (!fullPath.startsWith(expectedRoot)) {
      return res.status(400).json({ error: 'Invalid file path' });
    }

    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Video not found' });
    }

    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.sendFile(fullPath);
  } catch (err) {
    console.error('Cow video media error:', err);
    return res.status(500).json({ error: 'Failed to load video' });
  }
});

// All routes below require authentication
router.use(authenticate);

function normalizeText(value = '') {
  return String(value)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-_]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getAiInferenceUrl() {
  if (!AI_INFERENCE_URL) {
    throw new Error('AI_INFERENCE_URL is not configured');
  }
  return AI_INFERENCE_URL;
}

function compactText(value = '') {
  return normalizeText(value).replace(/\s+/g, '');
}

function toTokens(value = '') {
  return normalizeText(value)
    .split(' ')
    .map((token) => token.trim())
    .filter((token) => token.length > 1);
}

function inferHeatmapMode(message = '') {
  const text = normalizeText(message);
  if (text.includes('ndwi') || text.includes('water') || text.includes('moisture') || text.includes('eau')) {
    return 'ndwi';
  }
  return 'ndvi';
}

function wantsFieldHeatmap(message = '') {
  const text = normalizeText(message);
  return (
    text.includes('field') ||
    text.includes('parcelle') ||
    text.includes('champ') ||
    text.includes('heatmap') ||
    text.includes('carte') ||
    text.includes('ndvi') ||
    text.includes('ndwi')
  );
}

function formatDiseaseLabel(label) {
  if (!label) return 'Unknown disease';
  return String(label).replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
}

function inferPlantLabelFromInference(inferData, fallback = 'Unknown plant') {
  const diseaseLabel = String(inferData?.disease?.label || '').trim();
  if (diseaseLabel.includes('___')) {
    const fromDiseasePrefix = diseaseLabel.split('___')[0].replace(/_/g, ' ').trim();
    if (fromDiseasePrefix) return fromDiseasePrefix;
  }
  return inferData?.plant?.label || fallback;
}

function isHealthyLabel(label) {
  if (!label) return false;
  return String(label).toLowerCase().includes('healthy');
}

function confidenceToSeverity(confidence, healthy) {
  if (healthy) return 'LOW';
  if (confidence >= 0.9) return 'CRITICAL';
  if (confidence >= 0.75) return 'HIGH';
  if (confidence >= 0.55) return 'MEDIUM';
  return 'LOW';
}

function summarizePlantDiseaseInference(inferData) {
  const plant = inferPlantLabelFromInference(inferData, 'unknown');
  const disease = inferData?.disease || {};
  const focus = inferData?.heatmap?.focus || {};
  const affected = Number(focus?.affected_percent);
  const affectedText = Number.isFinite(affected) ? `${affected.toFixed(2)}%` : 'n/a';

  return [
    `Plant: ${plant}`,
    `Disease: ${disease.label || 'unknown'} (${(Number(disease.confidence || 0) * 100).toFixed(1)}%)`,
    `Status: ${disease.status || 'unknown'}`,
    `Affected area: ${affectedText}`,
  ].join('\n');
}

function buildPlantDiseaseAssistantResponse(inferData, detection) {
  const plantLabel = inferPlantLabelFromInference(inferData, detection?.cropType || 'Unknown plant');
  const diseaseLabel = inferData?.disease?.label || detection?.diseaseName || 'Unknown disease';
  const status = String(inferData?.disease?.status || '').toLowerCase() === 'healthy' ? 'Healthy' : 'Diseased';
  const confidence = Number(inferData?.disease?.confidence ?? detection?.confidence ?? 0);
  const affected = Number(inferData?.heatmap?.focus?.affected_percent);
  const affectedText = Number.isFinite(affected) ? `${affected.toFixed(2)}%` : 'n/a';
  const severity = detection?.severity || 'LOW';
  const treatment = detection?.treatment || 'Continue routine monitoring.';

  const commonActions = status === 'Healthy'
    ? [
        'Keep weekly visual monitoring for early symptom changes.',
        'Maintain balanced irrigation and avoid leaf wetness at night.',
        'Continue preventive hygiene (remove fallen infected debris).',
      ]
    : [
        'Isolate affected leaves/plants to limit spread.',
        'Sanitize tools after handling infected plants.',
        'Apply a targeted fungicide/biocontrol according to local agronomy guidance.',
      ];

  return [
    `### Plant Disease Detection Result`,
    `- Plant: **${plantLabel}**`,
    `- Predicted condition: **${diseaseLabel}**`,
    `- Status: **${status}**`,
    `- Confidence: **${(confidence * 100).toFixed(1)}%**`,
    `- Severity: **${severity}**`,
    `- Affected area (heatmap): **${affectedText}**`,
    '',
    `### Recommended Actions`,
    ...commonActions.map((item) => `- ${item}`),
    '',
    `### Suggested Treatment`,
    `- ${treatment}`,
    '',
    `If you want, I can also provide a prevention plan for the next 7-14 days based on this diagnosis.`,
  ].join('\n');
}

function wantsPlantDiseaseVisual(message = '') {
  const text = normalizeText(message);
  return (
    text.includes('disease') ||
    text.includes('plant disease') ||
    text.includes('leaf') ||
    text.includes('maladie') ||
    text.includes('maladies') ||
    text.includes('plant') ||
    text.includes('spot') ||
    text.includes('infection') ||
    text.includes('fungus')
  );
}

function wantsWeatherVisual(message = '') {
  const text = normalizeText(message);
  return (
    text.includes('weather') ||
    text.includes('meteo') ||
    text.includes('météo') ||
    text.includes('rain') ||
    text.includes('pluie') ||
    text.includes('temperature') ||
    text.includes('forecast') ||
    text.includes('prevision') ||
    text.includes('prévision')
  );
}

function wantsResourceVisual(message = '') {
  const text = normalizeText(message);
  return (
    text.includes('resource') ||
    text.includes('ressource') ||
    text.includes('fertilizer') ||
    text.includes('fertiliser') ||
    text.includes('fertilisant') ||
    text.includes('engrais') ||
    text.includes('cost') ||
    text.includes('cout') ||
    text.includes('coût') ||
    text.includes('budget') ||
    text.includes('management')
  );
}

function extractPlantDetectionIdFromContent(content = '') {
  const raw = String(content || '');
  const match = raw.match(/Plant disease result:\s*([a-zA-Z0-9\-]+)/i);
  return match?.[1] || null;
}

function extractFieldHeatmapMarkerFromContent(content = '') {
  const raw = String(content || '');
  const match = raw.match(/Field heatmap result:\s*([a-zA-Z0-9\-]+):(ndvi|ndwi|soil|risk)/i);
  if (!match) return null;
  return { fieldId: match[1], mode: match[2].toLowerCase() };
}

function extractAnnotatedVideoUrlFromContent(content = '') {
  const raw = String(content || '');
  const match = raw.match(/Annotated video:\s*(https?:\/\/\S+|\/media\/\S+|\/api\/assistant\/cow-video\/media\/\S+)/i);
  return match?.[1] || null;
}

function extractCowVideoSummaryFromContent(content = '') {
  const raw = String(content || '');
  const match = raw.match(/Cow video summary:\s*([A-Za-z0-9_-]+)/i);
  if (!match) return null;
  try {
    return JSON.parse(Buffer.from(match[1], 'base64url').toString('utf8'));
  } catch (_) {
    return null;
  }
}

function encodeCowVideoSummary(summary) {
  if (!summary) return null;
  try {
    return Buffer.from(JSON.stringify(summary), 'utf8').toString('base64url');
  } catch (_) {
    return null;
  }
}

function encodeAssistantPayload(payload) {
  if (!payload) return null;
  try {
    return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  } catch (_) {
    return null;
  }
}

function decodeAssistantPayload(content = '', marker) {
  const raw = String(content || '');
  const match = raw.match(new RegExp(`${marker}:\\s*([A-Za-z0-9_-]+)`, 'i'));
  if (!match) return null;
  try {
    return JSON.parse(Buffer.from(match[1], 'base64url').toString('utf8'));
  } catch (_) {
    return null;
  }
}

function buildCowVideoUiPayloadFromUrl(videoUrl, summary = null) {
  if (!videoUrl) return null;
  return {
    type: 'cow_bcs_video',
    videoUrl,
    originalVideoUrl: videoUrl,
    localVideoUrl: String(videoUrl).startsWith('/api/assistant/cow-video/media/') ? videoUrl : null,
    summary,
  };
}

function buildPlantDiseaseUiPayload(detection) {
  if (!detection?.id) return null;
  return {
    type: 'plant_disease',
    detectionId: detection.id,
    resultUrl: `/diseases?detectionId=${encodeURIComponent(detection.id)}`,
    classifier: 'segformer',
    summary: {
      id: detection.id,
      label: detection.diseaseName,
      disease: detection.diseaseName,
      crop_type: detection.cropType,
      confidence: Number(detection.confidence || 0),
      severity: detection.severity,
      treatment: detection.treatment,
      detected_at: detection.detectedAt,
      affected_percent: null,
    },
    heatmap: {
      overlay_base64: null,
      original_url: detection.imagePath || null,
      output_size: null,
      // If media files were persisted on disk, expose URLs
      overlay_url: fs.existsSync(path.join(detectionMediaDir, `${detection.id}-overlay.png`))
        ? `/api/diseases/media/${encodeURIComponent(detection.id + '-overlay.png')}`
        : null,
      input_url: fs.existsSync(path.join(detectionMediaDir, `${detection.id}-input.png`))
        ? `/api/diseases/media/${encodeURIComponent(detection.id + '-input.png')}`
        : null,
      transparent_url: fs.existsSync(path.join(detectionMediaDir, `${detection.id}-transparent.png`))
        ? `/api/diseases/media/${encodeURIComponent(detection.id + '-transparent.png')}`
        : null,
    },
  };
}

function summarizeCowVideoInference(inferData) {
  const summary = inferData?.summary || {};
  const distribution = summary.distribution || {};
  const distText = Object.entries(distribution)
    .map(([key, value]) => {
      const label = value.classification || value.label || key;
      return `${label}: ${value.count} (${(Number(value.avg_confidence || 0) * 100).toFixed(1)}%)`;
    })
    .join(', ');

  const animalDistribution = summary.animal_distribution || {};
  const animalText = Object.entries(animalDistribution)
    .map(([key, value]) => `${key}: ${value.count} (${(Number(value.avg_confidence || 0) * 100).toFixed(1)}%)`)
    .join(', ');

  const breedDistribution = summary.cow_breed_distribution || {};
  const breedText = Object.entries(breedDistribution)
    .map(([key, value]) => `${key}: ${value.count} (${(Number(value.avg_confidence || 0) * 100).toFixed(1)}%)`)
    .join(', ');

  const avgAge = Number.isFinite(Number(summary.avg_age_years))
    ? `${Number(summary.avg_age_years).toFixed(1)} years`
    : 'n/a';

  return [
    `Tracked animals: ${summary.tracked_animals ?? summary.tracked_cows ?? 0}`,
    `Tracked cows: ${summary.tracked_cows || 0}`,
    `Dominant animal: ${summary.dominant_animal_type || 'unknown'} (${(Number(summary.dominant_animal_confidence || 0) * 100).toFixed(1)}%)`,
    `Dominant body condition: ${summary.dominant_bcs_classification || summary.dominant_label || summary.dominant_bcs || 'unknown'} (${(Number(summary.dominant_confidence || 0) * 100).toFixed(1)}%)`,
    `Dominant cow breed: ${summary.dominant_breed || 'n/a'} (${(Number(summary.dominant_breed_confidence || 0) * 100).toFixed(1)}%)`,
    `Average cow age: ${avgAge}`,
    `Animal distribution: ${animalText || 'n/a'}`,
    `Cow breed distribution: ${breedText || 'n/a'}`,
    `Body condition distribution: ${distText || 'n/a'}`,
    `Frames: ${summary.processed_frames || 0}/${summary.total_frames || 0}`,
  ].join('\n');
}

function buildCowVideoUiPayload(inferData) {
  const videoPath = inferData?.video_path || '';
  const fileName = path.basename(videoPath);
  const localVideoUrl = fileName ? `/api/assistant/cow-video/media/${encodeURIComponent(fileName)}` : null;
  const directVideoUrl = inferData?.video_url || null;

  if (!directVideoUrl && !localVideoUrl) return null;
  return {
    type: 'cow_bcs_video',
    videoUrl: directVideoUrl || localVideoUrl,
    originalVideoUrl: directVideoUrl,
    localVideoUrl,
    videoPath: inferData.video_path,
    fileName,
    detector: inferData.detector,
    classifier: inferData.classifier,
    summary: inferData.summary || null,
  };
}

function parseNumberWithinRange(value, fallback, min, max) {
  const parsed = Number(value);
  const safeFallback = Number.isFinite(Number(fallback)) ? Number(fallback) : min;
  const resolved = Number.isFinite(parsed) ? parsed : safeFallback;
  return Math.min(max, Math.max(min, resolved));
}

function pickRequestedField(message, fields) {
  if (!fields?.length) return null;
  const text = normalizeText(message);
  const textCompact = compactText(message);
  const textTokens = new Set(toTokens(message));

  let bestField = null;
  let bestScore = -1;

  for (const field of fields) {
    const name = normalizeText(field.name || '');
    const nameCompact = compactText(field.name || '');
    const nameTokens = toTokens(field.name || '');
    const crop = normalizeText(field.cropType || '');

    let score = 0;

    if (!name) continue;

    if (text === name) score += 12;
    if (textCompact && nameCompact && (textCompact.includes(nameCompact) || nameCompact.includes(textCompact))) score += 8;
    if (text.includes(name)) score += 6;
    if (name.includes(text) && text.length >= 4) score += 4;
    if (crop && text.includes(crop)) score += 2;

    const overlap = nameTokens.filter((token) => textTokens.has(token)).length;
    score += overlap * 2;

    if (nameTokens.some((token) => token.length > 3 && text.includes(token))) score += 1;

    if (score > bestScore) {
      bestScore = score;
      bestField = field;
    }
  }

  if (!bestField) return fields.length === 1 ? fields[0] : null;
  if (bestScore <= 0 && fields.length > 1) return null;
  return bestField;
}

function buildFieldHeatmapPayload(field, mode) {
  const polygon = normalizePolygon(field?.polygon);
  if (!field || !polygon || polygon.length < 3) {
    return null;
  }

  return {
    type: 'field_heatmap',
    mode,
    field: {
      id: field.id,
      name: field.name,
      polygon,
      area: field.area,
      cropType: field.cropType,
      soilType: field.soilType,
      status: field.status,
      color: field.color,
      ndvi: field.ndvi,
      ndwi: field.ndwi,
    },
  };
}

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

async function pickUserFarm(userId) {
  return prisma.farm.findFirst({
    where: { userId },
    include: { fields: { orderBy: { createdAt: 'asc' }, take: 1 } },
    orderBy: { createdAt: 'asc' },
  });
}

async function buildWeatherUiPayload(userId) {
  const farm = await pickUserFarm(userId);
  if (!farm?.latitude || !farm?.longitude) {
    const latest = await prisma.weatherData.findFirst({
      where: farm?.id ? { farmId: farm.id, forecast: false } : { farm: { userId }, forecast: false },
      orderBy: { recordedAt: 'desc' },
    });
    if (!latest) return null;
    return {
      type: 'weather_visual',
      farm: farm ? { id: farm.id, name: farm.name, location: farm.location } : null,
      current: latest,
      forecast: [],
      source: 'saved',
    };
  }

  const params = new URLSearchParams({
    latitude: String(farm.latitude),
    longitude: String(farm.longitude),
    current: 'temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,uv_index,weather_code',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,uv_index_max',
    forecast_days: '7',
    timezone: 'auto',
  });

  try {
    const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`);
    if (!response.ok) throw new Error(`Weather fetch failed: ${response.status}`);
    const data = await response.json();
    const current = data.current || {};
    const daily = data.daily || {};
    const times = daily.time || [];

    return {
      type: 'weather_visual',
      farm: { id: farm.id, name: farm.name, location: farm.location },
      current: {
        recordedAt: current.time ? new Date(current.time).toISOString() : new Date().toISOString(),
        temperature: Number(current.temperature_2m ?? 0),
        humidity: Number(current.relative_humidity_2m ?? 0),
        rainfall: Number(current.precipitation ?? 0),
        windSpeed: Number(current.wind_speed_10m ?? 0),
        uvIndex: Number(current.uv_index ?? 0),
        condition: weatherCondition(current.weather_code),
      },
      forecast: times.map((time, index) => ({
        recordedAt: new Date(time).toISOString(),
        temperature: Number(daily.temperature_2m_max?.[index] ?? 0),
        minTemperature: Number(daily.temperature_2m_min?.[index] ?? 0),
        rainfall: Number(daily.precipitation_sum?.[index] ?? 0),
        windSpeed: Number(daily.wind_speed_10m_max?.[index] ?? 0),
        uvIndex: Number(daily.uv_index_max?.[index] ?? 0),
        condition: weatherCondition(daily.weather_code?.[index]),
      })),
      source: 'live',
    };
  } catch (err) {
    console.warn('Assistant live weather unavailable:', err.message);
    const latest = await prisma.weatherData.findFirst({
      where: { farmId: farm.id, forecast: false },
      orderBy: { recordedAt: 'desc' },
    });
    if (!latest) return null;
    return {
      type: 'weather_visual',
      farm: { id: farm.id, name: farm.name, location: farm.location },
      current: latest,
      forecast: [],
      source: 'saved',
    };
  }
}

async function buildResourceUiPayload(userId) {
  const farm = await pickUserFarm(userId);
  const where = farm?.id ? { farmId: farm.id, farm: { userId } } : { farm: { userId } };

  const [summaryRows, latestResources, latestWeather] = await Promise.all([
    prisma.resourceUsage.groupBy({
      by: ['type'],
      where,
      _sum: { totalCost: true, quantity: true },
      _count: { _all: true },
    }),
    prisma.resourceUsage.findMany({
      where,
      orderBy: { appliedDate: 'desc' },
      take: 6,
    }),
    prisma.weatherData.findFirst({
      where: farm?.id ? { farmId: farm.id, forecast: false } : { farm: { userId }, forecast: false },
      orderBy: { recordedAt: 'desc' },
    }),
  ]);

  const summary = summaryRows.map((row) => ({
    type: row.type,
    totalCost: Number(row._sum.totalCost || 0),
    totalQuantity: Number(row._sum.quantity || 0),
    count: Number(row._count._all || 0),
  }));

  let recommendation = null;
  try {
    const metaResponse = await fetch(`${getAiInferenceUrl()}/fertilizer/meta`);
    const meta = metaResponse.ok ? await metaResponse.json() : null;
    const options = meta?.options || {};
    const defaults = meta?.defaults || {};
    const firstField = farm?.fields?.[0] || null;
    const payload = {
      crop_type: firstField?.cropType || options.crop_types?.[0] || 'Wheat',
      region: options.regions?.[0] || farm?.location || 'North',
      governorate: options.governorates?.[0] || farm?.location || 'Tunis',
      soil_type: firstField?.soilType || options.soil_types?.[0] || 'Loam',
      soil_n: Number(defaults.soil_n ?? 90),
      soil_p: Number(defaults.soil_p ?? 40),
      soil_k: Number(defaults.soil_k ?? 120),
      temperature: Number(latestWeather?.temperature ?? defaults.temperature ?? 24),
      humidity: Number(latestWeather?.humidity ?? defaults.humidity ?? 55),
      moisture: Number(defaults.moisture ?? 45),
      area_hectares: Number(firstField?.area ?? defaults.area_hectares ?? 1),
    };

    const recResponse = await fetch(`${getAiInferenceUrl()}/fertilizer/recommend`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (recResponse.ok) {
      const recData = await recResponse.json();
      recommendation = {
        input: payload,
        recommendation: recData?.recommendation || null,
      };
    }
  } catch (err) {
    console.warn('Assistant resource recommendation unavailable:', err.message);
  }

  return {
    type: 'resource_visual',
    farm: farm ? { id: farm.id, name: farm.name, location: farm.location } : null,
    summary,
    latestResources,
    totalCost: summary.reduce((sum, row) => sum + row.totalCost, 0),
    recommendation,
  };
}

async function findRecentCachedAssistantReply(userId, message, language = 'fr') {
  const text = String(message || '').trim();
  if (!text) return null;

  const recent = await prisma.chatMessage.findMany({
    where: {
      userId,
      language,
      createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    },
    orderBy: { createdAt: 'asc' },
    take: 120,
  });

  for (let index = recent.length - 2; index >= 0; index--) {
    const userMsg = recent[index];
    const botMsg = recent[index + 1];
    if (
      userMsg?.role === 'USER'
      && botMsg?.role === 'ASSISTANT'
      && String(userMsg.content || '').trim() === text
    ) {
      return { userMsg, botMsg };
    }
  }

  return null;
}

async function buildUiFromAssistantContent(userId, content) {
  const weatherPayload = decodeAssistantPayload(content, 'Weather visual result');
  if (weatherPayload?.type === 'weather_visual') return weatherPayload;

  const resourcePayload = decodeAssistantPayload(content, 'Resource visual result');
  if (resourcePayload?.type === 'resource_visual') return resourcePayload;

  const detectionId = extractPlantDetectionIdFromContent(content);
  if (detectionId) {
    const detection = await prisma.diseaseDetection.findFirst({
      where: { userId, id: detectionId },
    });
    return buildPlantDiseaseUiPayload(detection);
  }

  const heatmapMarker = extractFieldHeatmapMarkerFromContent(content);
  if (heatmapMarker?.fieldId) {
    const field = await prisma.field.findFirst({
      where: { id: heatmapMarker.fieldId, farm: { userId } },
    });
    return buildFieldHeatmapPayload(field, heatmapMarker.mode);
  }

  const videoUrl = extractAnnotatedVideoUrlFromContent(content);
  if (videoUrl) return buildCowVideoUiPayloadFromUrl(videoUrl, extractCowVideoSummaryFromContent(content));

  return null;
}

function normalizePolygon(rawPolygon) {
  if (!rawPolygon) return null;

  let parsed = rawPolygon;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch (_) {
      return null;
    }
  }

  if (!Array.isArray(parsed)) return null;

  // GeoJSON Polygon coordinates: [[[lng,lat], ...]]
  if (Array.isArray(parsed[0]) && Array.isArray(parsed[0][0]) && typeof parsed[0][0][0] === 'number') {
    const ring = parsed[0];
    return ring
      .filter((pt) => Array.isArray(pt) && pt.length >= 2)
      .map((pt) => [pt[1], pt[0]]);
  }

  // Direct [ [lat,lng], ... ]
  if (Array.isArray(parsed[0]) && typeof parsed[0][0] === 'number') {
    return parsed
      .filter((pt) => Array.isArray(pt) && pt.length >= 2)
      .map((pt) => [Number(pt[0]), Number(pt[1])]);
  }

  return null;
}

// ─── Multer config for file uploads (audio + images) ───
const uploadsDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const detectionMediaDir = path.join(uploadsDir, 'detections');
if (!fs.existsSync(detectionMediaDir)) fs.mkdirSync(detectionMediaDir, { recursive: true });

const heatmapCacheDir = path.join(uploadsDir, 'heatmaps');
if (!fs.existsSync(heatmapCacheDir)) fs.mkdirSync(heatmapCacheDir, { recursive: true });

function djb2HashServer(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = (h * 33) ^ str.charCodeAt(i);
  return (h >>> 0).toString(36);
}

/* ═════════════════════════════════════════════════════
   GET /api/assistant/heatmap-cache
   Check for a persisted heatmap cache for a field+mode
   Params: fieldId, mode
   ═════════════════════════════════════════════════════ */
router.get('/heatmap-cache', async (req, res) => {
  try {
    const { fieldId, mode } = req.query;
    if (!fieldId) return res.status(400).json({ error: 'fieldId is required' });
    const field = await prisma.field.findUnique({ where: { id: String(fieldId) } });
    if (!field) return res.status(404).json({ error: 'Field not found' });

    const poly = JSON.stringify(field.polygon || '');
    const hash = djb2HashServer(poly);
    const key = `${fieldId}-${mode || 'ndvi'}-${hash}`;
    const filePath = path.join(heatmapCacheDir, `${key}.json`);
    if (!fs.existsSync(filePath)) return res.status(204).send();

    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    return res.json({ cache: parsed });
  } catch (err) {
    console.error('Heatmap cache read error:', err);
    res.status(500).json({ error: err.message });
  }
});

/* ═════════════════════════════════════════════════════
   POST /api/assistant/heatmap-cache
   Persist heatmap prediction to server cache
   Body: { fieldId, mode, cache }
   ═════════════════════════════════════════════════════ */
router.post('/heatmap-cache', async (req, res) => {
  try {
    const { fieldId, mode, cache } = req.body || {};
    if (!fieldId || !cache) return res.status(400).json({ error: 'fieldId and cache are required' });
    const field = await prisma.field.findUnique({ where: { id: String(fieldId) } });
    if (!field) return res.status(404).json({ error: 'Field not found' });

    const poly = JSON.stringify(field.polygon || '');
    const hash = djb2HashServer(poly);
    const key = `${fieldId}-${mode || 'ndvi'}-${hash}`;
    const filePath = path.join(heatmapCacheDir, `${key}.json`);

    fs.writeFileSync(filePath, JSON.stringify(cache));
    res.status(201).json({ message: 'cached', key });
  } catch (err) {
    console.error('Heatmap cache write error:', err);
    res.status(500).json({ error: err.message });
  }
});

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadsDir),
    filename: (req, file, cb) => cb(null, `${Date.now()}-${file.originalname}`),
  }),
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB max
  fileFilter: (req, file, cb) => {
    const allowed = /\.(webm|wav|mp3|m4a|ogg|flac|mp4|png|jpg|jpeg|gif|bmp|tiff|pdf)$/i;
    if (allowed.test(path.extname(file.originalname))) cb(null, true);
    else cb(new Error('Unsupported file type'));
  },
});

/* ═════════════════════════════════════════════════════
   POST /api/assistant/chat
   RAG-powered chat — text input
   ═════════════════════════════════════════════════════ */
router.post('/chat', async (req, res) => {
  try {
    const { message, language } = req.body;
    if (!message?.trim()) return res.status(400).json({ error: 'Message is required' });
    const cleanMessage = message.trim();
    const responseLanguage = language || 'fr';

    const visualIntent = wantsWeatherVisual(cleanMessage) || wantsResourceVisual(cleanMessage);
    const cachedPair = await findRecentCachedAssistantReply(req.user.id, cleanMessage, responseLanguage);
    const cachedHasVisual = cachedPair && (
      decodeAssistantPayload(cachedPair.botMsg.content, 'Weather visual result')
      || decodeAssistantPayload(cachedPair.botMsg.content, 'Resource visual result')
    );
    if (cachedPair && (!visualIntent || cachedHasVisual)) {
      const userMsg = await prisma.chatMessage.create({
        data: { userId: req.user.id, role: 'USER', content: cleanMessage, language: responseLanguage },
      });
      const botMsg = await prisma.chatMessage.create({
        data: { userId: req.user.id, role: 'ASSISTANT', content: cachedPair.botMsg.content, language: responseLanguage },
      });
      const ui = await buildUiFromAssistantContent(req.user.id, botMsg.content);

      return res.json({
        userMessage: userMsg,
        botMessage: {
          ...botMsg,
          ui,
          cached: true,
        },
      });
    }

    // Save user message
    const userMsg = await prisma.chatMessage.create({
      data: { userId: req.user.id, role: 'USER', content: cleanMessage, language: responseLanguage },
    });

    // Load chat history
    const history = await prisma.chatMessage.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'asc' },
      take: 20,
    });

    let ui = null;
    let visualContext = '';
    if (wantsWeatherVisual(cleanMessage)) {
      ui = await buildWeatherUiPayload(req.user.id);
      if (ui?.current) {
        visualContext = [
          '[LIVE WEATHER]',
          `Farm: ${ui.farm?.name || 'Farm'} (${ui.farm?.location || 'n/a'})`,
          `Current: ${ui.current.temperature}C, ${ui.current.condition}, humidity ${ui.current.humidity}%, wind ${ui.current.windSpeed} km/h, rain ${ui.current.rainfall} mm`,
          `Forecast days: ${(ui.forecast || []).map((day) => `${new Date(day.recordedAt).toISOString().slice(0, 10)} ${day.temperature}C ${day.condition} rain ${day.rainfall}mm`).join('; ')}`,
        ].join('\n');
      }
    }

    if (!ui && wantsResourceVisual(cleanMessage)) {
      ui = await buildResourceUiPayload(req.user.id);
      const rec = ui?.recommendation?.recommendation?.recommended;
      visualContext = [
        '[RESOURCE MANAGEMENT]',
        `Farm: ${ui?.farm?.name || 'Farm'} (${ui?.farm?.location || 'n/a'})`,
        `Total recorded cost: ${Number(ui?.totalCost || 0).toFixed(2)} TND`,
        `Cost by type: ${(ui?.summary || []).map((row) => `${row.type}: ${row.totalCost.toFixed(2)} TND`).join(', ') || 'none'}`,
        rec ? `Recommended fertilizer: ${rec.type}, confidence ${(Number(rec.confidence || 0) * 100).toFixed(1)}%, estimated cost ${Number(rec.estimated_total_cost_tnd || 0).toFixed(2)} TND` : 'Fertilizer recommendation unavailable',
      ].join('\n');
    }

    // Get farm context for RAG enrichment
    const farmContext = await getFarmContext(req.user.id);

    // Generate RAG response
    const aiResponse = await ragChat(visualContext ? `${cleanMessage}\n\n${visualContext}` : cleanMessage, history, farmContext);

    if (!ui && wantsFieldHeatmap(cleanMessage)) {
      const userFields = await prisma.field.findMany({
        where: { farm: { userId: req.user.id } },
        orderBy: { createdAt: 'asc' },
      });
      const requestedField = pickRequestedField(cleanMessage, userFields);
      ui = buildFieldHeatmapPayload(requestedField, inferHeatmapMode(cleanMessage));
    }

    // Disease assistant card: attach latest user detection when disease intent is detected.
    if (!ui && wantsPlantDiseaseVisual(cleanMessage)) {
      const latestDetection = await prisma.diseaseDetection.findFirst({
        where: { userId: req.user.id },
        orderBy: { detectedAt: 'desc' },
      });
      ui = buildPlantDiseaseUiPayload(latestDetection);
    }

    let persistentContent = aiResponse;
    if (ui?.type === 'plant_disease' && ui?.detectionId) {
      persistentContent = `${aiResponse}\n\nPlant disease result: ${ui.detectionId}`;
    } else if (ui?.type === 'field_heatmap' && ui?.field?.id) {
      persistentContent = `${aiResponse}\n\nField heatmap result: ${ui.field.id}:${ui.mode || inferHeatmapMode(cleanMessage)}`;
    } else if (ui?.type === 'weather_visual') {
      const encoded = encodeAssistantPayload(ui);
      if (encoded) persistentContent = `${aiResponse}\n\nWeather visual result: ${encoded}`;
    } else if (ui?.type === 'resource_visual') {
      const encoded = encodeAssistantPayload(ui);
      if (encoded) persistentContent = `${aiResponse}\n\nResource visual result: ${encoded}`;
    }

    // Save assistant message
    const botMsg = await prisma.chatMessage.create({
      data: { userId: req.user.id, role: 'ASSISTANT', content: persistentContent, language: responseLanguage },
    });

    res.json({
      userMessage: userMsg,
      botMessage: {
        ...botMsg,
        ui,
      },
    });
  } catch (err) {
    console.error('Chat error:', err);
    res.status(500).json({ error: err.message });
  }
});

router.post('/cow-video', upload.single('video'), async (req, res) => {
  try {
    const message = String(req.body?.message || '').trim();
    if (!message) return res.status(400).json({ error: 'Message is required' });
    if (!req.file) return res.status(400).json({ error: 'Video file is required' });

    const frameStride = Math.round(
      parseNumberWithinRange(
        req.body?.frameStride,
        Number(process.env.COW_VIDEO_FRAME_STRIDE || 6),
        1,
        90,
      ),
    );
    const detectorConf = parseNumberWithinRange(
      req.body?.conf,
      Number(process.env.COW_VIDEO_DET_CONF || 0.4),
      0.05,
      0.95,
    );
    const detectorIou = parseNumberWithinRange(
      req.body?.iou,
      Number(process.env.COW_VIDEO_DET_IOU || 0.5),
      0.1,
      0.95,
    );
    const animalRefreshFrames = Math.round(
      parseNumberWithinRange(
        req.body?.animalRefreshFrames,
        Number(process.env.COW_VIDEO_ANIMAL_REFRESH || frameStride * 3),
        frameStride,
        600,
      ),
    );
    const cowRefreshFrames = Math.round(
      parseNumberWithinRange(
        req.body?.cowRefreshFrames,
        Number(process.env.COW_VIDEO_COW_REFRESH || frameStride * 4),
        frameStride,
        900,
      ),
    );

    const userMsg = await prisma.chatMessage.create({
      data: {
        userId: req.user.id,
        role: 'USER',
        content: message,
        language: req.body?.language || 'fr',
      },
    });

    const history = await prisma.chatMessage.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'asc' },
      take: 20,
    });

    const fileBuffer = fs.readFileSync(req.file.path);
    const formData = new FormData();
    formData.append(
      'video',
      new Blob([fileBuffer], { type: req.file.mimetype || 'video/mp4' }),
      req.file.originalname,
    );
    formData.append('question', message);
    formData.append('frame_stride', String(frameStride));
    formData.append('detector_model', 'yolov8n.pt');
    formData.append('conf', String(detectorConf));
    formData.append('iou', String(detectorIou));
    formData.append('animal_refresh_frames', String(animalRefreshFrames));
    formData.append('cow_refresh_frames', String(cowRefreshFrames));

    const inferResponse = await fetch(`${getAiInferenceUrl()}/bcs/video/infer`, {
      method: 'POST',
      body: formData,
    });

    if (!inferResponse.ok) {
      const details = await inferResponse.text();
      throw new Error(`Video inference failed: ${details}`);
    }

    const inferData = await inferResponse.json();
    const farmContext = await getFarmContext(req.user.id);
    const ragPrompt = `${message}\n\n[BCS VIDEO ANALYSIS]\n${summarizeCowVideoInference(inferData)}`;
    const aiResponse = await ragChat(ragPrompt, history, farmContext);

    const payload = buildCowVideoUiPayload(inferData);
    const encodedSummary = encodeCowVideoSummary(payload?.summary || inferData?.summary || null);
    const persistentContent = [
      aiResponse,
      `Annotated video: ${payload?.videoUrl || inferData.video_url}`,
      encodedSummary ? `Cow video summary: ${encodedSummary}` : null,
    ].filter(Boolean).join('\n\n');
    const botMsg = await prisma.chatMessage.create({
      data: {
        userId: req.user.id,
        role: 'ASSISTANT',
        content: persistentContent,
        language: req.body?.language || 'fr',
      },
    });

    res.json({
      userMessage: {
        ...userMsg,
        ui: {
          type: 'video_upload',
          fileName: req.file.originalname,
        },
      },
      botMessage: {
        ...botMsg,
        ui: payload,
      },
      inference: inferData,
    });
  } catch (err) {
    console.error('Cow video chat error:', err);
    res.status(500).json({ error: err.message });
  } finally {
    if (req.file?.path) {
      try { fs.unlinkSync(req.file.path); } catch (_) {}
    }
  }
});

router.post('/plant-image', upload.single('image'), async (req, res) => {
  try {
    const message = String(req.body?.message || '').trim();
    if (!message) return res.status(400).json({ error: 'Message is required' });
    if (!req.file) return res.status(400).json({ error: 'Image file is required' });
    if (!String(req.file.mimetype || '').startsWith('image/')) {
      return res.status(400).json({ error: 'Only image uploads are supported for plant disease analysis' });
    }

    const userMsg = await prisma.chatMessage.create({
      data: {
        userId: req.user.id,
        role: 'USER',
        content: message,
        language: req.body?.language || 'fr',
      },
    });

    const history = await prisma.chatMessage.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'asc' },
      take: 20,
    });

    const fileBuffer = fs.readFileSync(req.file.path);
    const formData = new FormData();
    formData.append(
      'image',
      new Blob([fileBuffer], { type: req.file.mimetype || 'image/jpeg' }),
      req.file.originalname || 'plant.jpg',
    );

    const inferResponse = await fetch(`${getAiInferenceUrl()}/plant-disease/predict`, {
      method: 'POST',
      body: formData,
    });

    if (!inferResponse.ok) {
      const details = await inferResponse.text();
      throw new Error(`Plant disease inference failed: ${details}`);
    }

    const inferData = await inferResponse.json();
    const diseaseLabel = inferData?.disease?.label;
    const plantLabel = inferPlantLabelFromInference(inferData, 'Unknown');
    const confidence = Number(inferData?.disease?.confidence || 0);
    const healthy = String(inferData?.disease?.status || '').toLowerCase() === 'healthy' || isHealthyLabel(diseaseLabel);
    const severity = confidenceToSeverity(confidence, healthy);

    const diseaseName = formatDiseaseLabel(diseaseLabel);
    const description = healthy
      ? `No visible disease markers detected for ${plantLabel}.`
      : `Visual model indicates ${diseaseName} on ${plantLabel}.`;
    const treatment = healthy
      ? 'Continue routine monitoring and preventive care.'
      : 'Isolate affected plants and consult an agronomist for targeted treatment.';

    const detection = await prisma.diseaseDetection.create({
      data: {
        userId: req.user.id,
        fieldId: null,
        cropType: plantLabel,
        imagePath: null,
        isPrediction: true,
        diseaseName,
        confidence,
        severity,
        description,
        treatment,
      },
    });

    // Persist heatmap/input media for later retrieval
    try {
      const heat = inferData?.heatmap || {};
      if (heat.input_base64) {
        const b64 = String(heat.input_base64).replace(/^data:image\/[a-z]+;base64,/, '');
        const buf = Buffer.from(b64, 'base64');
        const fn = path.join(detectionMediaDir, `${detection.id}-input.png`);
        fs.writeFileSync(fn, buf);
      }
      if (heat.overlay_base64) {
        const b64 = String(heat.overlay_base64).replace(/^data:image\/[a-z]+;base64,/, '');
        const buf = Buffer.from(b64, 'base64');
        const fn = path.join(detectionMediaDir, `${detection.id}-overlay.png`);
        fs.writeFileSync(fn, buf);
      }
      if (heat.transparent_base64) {
        const b64 = String(heat.transparent_base64).replace(/^data:image\/[a-z]+;base64,/, '');
        const buf = Buffer.from(b64, 'base64');
        const fn = path.join(detectionMediaDir, `${detection.id}-transparent.png`);
        fs.writeFileSync(fn, buf);
      }
    } catch (err) {
      console.warn('Failed to persist assistant detection media:', err.message);
    }

    const farmContext = await getFarmContext(req.user.id);
    let aiResponse = buildPlantDiseaseAssistantResponse(inferData, detection);

    // Optional enrichment from RAG while keeping the core diagnosis grounded in model output.
    try {
      const ragPrompt = [
        'Use the following confirmed plant disease detection facts.',
        'Do not contradict them and do not refuse the request.',
        'Return only concise farming guidance.',
        '',
        summarizePlantDiseaseInference(inferData),
      ].join('\n');
      const ragSuggestion = await ragChat(ragPrompt, history, farmContext);
      if (ragSuggestion && typeof ragSuggestion === 'string') {
        aiResponse = `${aiResponse}\n\n### Additional Agronomy Notes\n${ragSuggestion}`;
      }
    } catch (_) {
      // Keep deterministic diagnosis response if enrichment fails.
    }

    const payload = buildPlantDiseaseUiPayload(detection);
    payload.classifier = inferData?.heatmap?.source === 'segmentation' ? 'segformer' : 'gradcam';
    payload.summary = {
      ...payload.summary,
      label: inferData?.disease?.label || payload.summary.label,
      disease: inferData?.disease?.label || payload.summary.disease,
      confidence: Number(inferData?.disease?.confidence ?? payload.summary.confidence ?? 0),
      status: inferData?.disease?.status || null,
      plant: inferPlantLabelFromInference(inferData, detection.cropType),
      affected_percent: Number(inferData?.heatmap?.focus?.affected_percent ?? NaN),
    };
    payload.heatmap = inferData?.heatmap || payload.heatmap;

    const persistentContent = `${aiResponse}\n\nPlant disease result: ${detection.id}`;
    const botMsg = await prisma.chatMessage.create({
      data: {
        userId: req.user.id,
        role: 'ASSISTANT',
        content: persistentContent,
        language: req.body?.language || 'fr',
      },
    });

    res.json({
      userMessage: {
        ...userMsg,
        ui: {
          type: 'image_upload',
          fileName: req.file.originalname,
        },
      },
      botMessage: {
        ...botMsg,
        ui: payload,
      },
      inference: inferData,
      detection,
    });
  } catch (err) {
    console.error('Plant image chat error:', err);
    res.status(500).json({ error: err.message });
  } finally {
    if (req.file?.path) {
      try { fs.unlinkSync(req.file.path); } catch (_) {}
    }
  }
});

/* ═════════════════════════════════════════════════════
   POST /api/assistant/transcribe
   Voice-to-text — Whisper STT
   ═════════════════════════════════════════════════════ */
router.post('/transcribe', upload.single('audio'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Audio file is required' });

    const language = req.body.language || null; // auto-detect
    const result = await transcribeAudio(req.file.path, language);

    res.json({
      text: result.text,
      language: result.language,
      duration: result.duration,
    });
  } catch (err) {
    console.error('Transcription error:', err);
    res.status(500).json({ error: err.message });
  } finally {
    if (req.file?.path) {
      try { fs.unlinkSync(req.file.path); } catch (_) {}
    }
  }
});

/* ═════════════════════════════════════════════════════
   GET /api/assistant/tts
   Text-to-speech proxy — fetches Google Translate TTS
   server-side to avoid CORS issues, streams MP3 back
   ═════════════════════════════════════════════════════ */
router.get('/tts', async (req, res) => {
  try {
    const { text, lang } = req.query;
    if (!text?.trim()) return res.status(400).json({ error: 'text is required' });
    const tl = lang || 'en';
    const encoded = encodeURIComponent(text.trim().slice(0, 200));
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${tl}&client=tw-ob&q=${encoded}`;
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Referer': 'https://translate.google.com/',
      },
    });
    if (!response.ok) return res.status(502).json({ error: 'TTS upstream failed' });
    res.set({ 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=86400' });
    const buffer = Buffer.from(await response.arrayBuffer());
    res.send(buffer);
  } catch (err) {
    console.error('TTS proxy error:', err.message);
    res.status(500).json({ error: 'TTS proxy failed' });
  }
});
router.post('/tts', (req, res) => res.redirect(307, `/api/assistant/tts?${new URLSearchParams(req.body)}`));

/* ═════════════════════════════════════════════════════
   POST /api/assistant/ocr
   Image OCR — Tesseract.js (Arabic + French)
   ═════════════════════════════════════════════════════ */
router.post('/ocr', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Image file is required' });

    const languages = req.body.languages ? req.body.languages.split(',') : ['ara', 'fra'];
    const ocrResult = await extractText(req.file.path, languages);

    // Attempt to parse soil report data
    const soilData = parseSoilReport(ocrResult.text);

    res.json({
      text: ocrResult.text,
      confidence: ocrResult.confidence,
      blocks: ocrResult.blocks,
      parsedSoilData: Object.keys(soilData).length > 0 ? soilData : null,
    });
  } catch (err) {
    console.error('OCR error:', err);
    res.status(500).json({ error: err.message });
  } finally {
    if (req.file?.path) {
      try { fs.unlinkSync(req.file.path); } catch (_) {}
    }
  }
});

/* ═════════════════════════════════════════════════════
   POST /api/assistant/voice-chat
   Combined: Transcribe audio → RAG chat → TTS response
   Full voice-in → voice-out pipeline
   ═════════════════════════════════════════════════════ */
router.post('/voice-chat', upload.single('audio'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Audio file is required' });

    // 1. Transcribe
    const transcription = await transcribeAudio(req.file.path, req.body.language || null);
    const cachedPair = await findRecentCachedAssistantReply(req.user.id, transcription.text, transcription.language);
    const visualIntent = wantsWeatherVisual(transcription.text) || wantsResourceVisual(transcription.text);
    const cachedHasVisual = cachedPair && (
      decodeAssistantPayload(cachedPair.botMsg.content, 'Weather visual result')
      || decodeAssistantPayload(cachedPair.botMsg.content, 'Resource visual result')
    );
    if (cachedPair && (!visualIntent || cachedHasVisual)) {
      const userMsg = await prisma.chatMessage.create({
        data: { userId: req.user.id, role: 'USER', content: transcription.text, language: transcription.language },
      });
      const botMsg = await prisma.chatMessage.create({
        data: { userId: req.user.id, role: 'ASSISTANT', content: cachedPair.botMsg.content, language: transcription.language },
      });
      const ui = await buildUiFromAssistantContent(req.user.id, botMsg.content);

      return res.json({
        transcription: transcription.text,
        response: botMsg.content,
        userMessage: userMsg,
        botMessage: {
          ...botMsg,
          ui,
          cached: true,
        },
        detectedLanguage: transcription.language,
      });
    }

    // 2. Save user message
    const userMsg = await prisma.chatMessage.create({
      data: { userId: req.user.id, role: 'USER', content: transcription.text, language: transcription.language },
    });

    // 3. Get context
    const history = await prisma.chatMessage.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'asc' },
      take: 20,
    });
    let ui = null;
    let visualContext = '';
    if (wantsWeatherVisual(transcription.text)) {
      ui = await buildWeatherUiPayload(req.user.id);
      if (ui?.current) {
        visualContext = `[LIVE WEATHER]\nCurrent: ${ui.current.temperature}C, ${ui.current.condition}, humidity ${ui.current.humidity}%, wind ${ui.current.windSpeed} km/h, rain ${ui.current.rainfall} mm`;
      }
    }
    if (!ui && wantsResourceVisual(transcription.text)) {
      ui = await buildResourceUiPayload(req.user.id);
      const rec = ui?.recommendation?.recommendation?.recommended;
      visualContext = `[RESOURCE MANAGEMENT]\nTotal recorded cost: ${Number(ui?.totalCost || 0).toFixed(2)} TND\n${rec ? `Recommended fertilizer: ${rec.type}, confidence ${(Number(rec.confidence || 0) * 100).toFixed(1)}%` : ''}`;
    }

    const farmContext = await getFarmContext(req.user.id);

    // 4. RAG chat
    const aiResponse = await ragChat(visualContext ? `${transcription.text}\n\n${visualContext}` : transcription.text, history, farmContext);

    if (!ui && wantsFieldHeatmap(transcription.text)) {
      const userFields = await prisma.field.findMany({
        where: { farm: { userId: req.user.id } },
        orderBy: { createdAt: 'asc' },
      });
      const requestedField = pickRequestedField(transcription.text, userFields);
      ui = buildFieldHeatmapPayload(requestedField, inferHeatmapMode(transcription.text));
    }

    let persistentContent = aiResponse;
    if (ui?.type === 'field_heatmap' && ui?.field?.id) {
      persistentContent = `${aiResponse}\n\nField heatmap result: ${ui.field.id}:${ui.mode || inferHeatmapMode(transcription.text)}`;
    } else if (ui?.type === 'weather_visual') {
      const encoded = encodeAssistantPayload(ui);
      if (encoded) persistentContent = `${aiResponse}\n\nWeather visual result: ${encoded}`;
    } else if (ui?.type === 'resource_visual') {
      const encoded = encodeAssistantPayload(ui);
      if (encoded) persistentContent = `${aiResponse}\n\nResource visual result: ${encoded}`;
    }

    // 5. Save bot message
    const botMsg = await prisma.chatMessage.create({
      data: { userId: req.user.id, role: 'ASSISTANT', content: persistentContent, language: transcription.language },
    });

    // 6. TTS is handled client-side via browser SpeechSynthesis (FREE)
    res.json({
      transcription: transcription.text,
      response: persistentContent,
      userMessage: userMsg,
      botMessage: {
        ...botMsg,
        ui,
      },
      detectedLanguage: transcription.language,
    });
  } catch (err) {
    console.error('Voice-chat error:', err);
    res.status(500).json({ error: err.message });
  } finally {
    if (req.file?.path) {
      try { fs.unlinkSync(req.file.path); } catch (_) {}
    }
  }
});

/* ═════════════════════════════════════════════════════
   POST /api/assistant/ingest
   Ingest a document (text or PDF) into the RAG knowledge base
   ═════════════════════════════════════════════════════ */
router.post('/ingest', upload.single('document'), async (req, res) => {
  try {
    let text = req.body.text || '';
    const metadata = { source: 'user-upload', userId: req.user.id, uploadedAt: new Date().toISOString() };

    // If a file was uploaded, extract text
    if (req.file) {
      const ext = path.extname(req.file.originalname).toLowerCase();
      if (ext === '.pdf') {
        const pdfParse = require('pdf-parse');
        const dataBuffer = fs.readFileSync(req.file.path);
        const pdfData = await pdfParse(dataBuffer);
        text = pdfData.text;
        metadata.filename = req.file.originalname;
        metadata.pages = String(pdfData.numpages);
      } else {
        // Assume plain text
        text = fs.readFileSync(req.file.path, 'utf-8');
        metadata.filename = req.file.originalname;
      }
      try { fs.unlinkSync(req.file.path); } catch (_) {}
    }

    if (!text.trim()) return res.status(400).json({ error: 'No text content to ingest' });

    if (req.body.topic) metadata.topic = req.body.topic;
    if (req.body.lang) metadata.lang = req.body.lang;

    const result = await ingestDocument(text, metadata);
    res.json({ message: 'Document ingested successfully', ...result });
  } catch (err) {
    console.error('Ingest error:', err);
    if (req.file?.path) try { fs.unlinkSync(req.file.path); } catch (_) {}
    res.status(500).json({ error: err.message });
  }
});

/* ═════════════════════════════════════════════════════
   POST /api/assistant/seed-kb
   Seed the knowledge base with built-in agriculture data
   ═════════════════════════════════════════════════════ */
router.post('/seed-kb', async (req, res) => {
  try {
    const result = await seedKnowledgeBase();
    res.json({ message: 'Knowledge base seeded', ...result });
  } catch (err) {
    console.error('Seed KB error:', err);
    res.status(500).json({ error: err.message });
  }
});

/* ═════════════════════════════════════════════════════
   GET /api/assistant/stats
   Get knowledge base stats
   ═════════════════════════════════════════════════════ */
router.get('/stats', async (req, res) => {
  try {
    const kbStats = await getStats();
    const messageCount = await prisma.chatMessage.count({
      where: { userId: req.user.id },
    });
    res.json({ knowledgeBase: kbStats, messageCount });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ═════════════════════════════════════════════════════
   GET /api/assistant/messages
   Get chat history
   ═════════════════════════════════════════════════════ */
router.get('/messages', async (req, res) => {
  try {
    const messages = await prisma.chatMessage.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    messages.reverse();

    const detectionIds = [...new Set(messages
      .map((msg) => extractPlantDetectionIdFromContent(msg.content))
      .filter(Boolean))];
    const fieldMarkers = messages
      .map((msg) => extractFieldHeatmapMarkerFromContent(msg.content))
      .filter(Boolean);
    const fieldIds = [...new Set(fieldMarkers.map((marker) => marker.fieldId))];

    let detectionById = new Map();
    if (detectionIds.length > 0) {
      const detections = await prisma.diseaseDetection.findMany({
        where: {
          userId: req.user.id,
          id: { in: detectionIds },
        },
      });
      detectionById = new Map(detections.map((det) => [det.id, det]));
    }

    let fieldById = new Map();
    if (fieldIds.length > 0) {
      const fields = await prisma.field.findMany({
        where: {
          id: { in: fieldIds },
          farm: { userId: req.user.id },
        },
      });
      fieldById = new Map(fields.map((field) => [field.id, field]));
    }

    const hydrated = messages.map((msg) => {
      if (msg.role !== 'ASSISTANT') return msg;
      const savedVisual = decodeAssistantPayload(msg.content, 'Weather visual result')
        || decodeAssistantPayload(msg.content, 'Resource visual result');
      if (savedVisual?.type) {
        return { ...msg, ui: savedVisual };
      }

      const detectionId = extractPlantDetectionIdFromContent(msg.content);
      if (detectionId) {
        const detection = detectionById.get(detectionId);
        if (!detection) return msg;

        return {
          ...msg,
          ui: buildPlantDiseaseUiPayload(detection),
        };
      }

      const heatmapMarker = extractFieldHeatmapMarkerFromContent(msg.content);
      if (heatmapMarker?.fieldId) {
        const field = fieldById.get(heatmapMarker.fieldId);
        const ui = buildFieldHeatmapPayload(field, heatmapMarker.mode);
        return ui ? { ...msg, ui } : msg;
      }

      const videoUrl = extractAnnotatedVideoUrlFromContent(msg.content);
      if (videoUrl) {
        return {
          ...msg,
          ui: buildCowVideoUiPayloadFromUrl(videoUrl, extractCowVideoSummaryFromContent(msg.content)),
        };
      }

      return msg;
    });

    res.json(hydrated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ═════════════════════════════════════════════════════
   DELETE /api/assistant/messages
   Clear chat history
   ═════════════════════════════════════════════════════ */
router.delete('/messages', async (req, res) => {
  try {
    await prisma.chatMessage.deleteMany({ where: { userId: req.user.id } });
    res.json({ message: 'Chat history cleared' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
