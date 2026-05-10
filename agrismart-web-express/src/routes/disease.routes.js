const express = require('express');
const router = express.Router();
const prisma = require('../config/db');
const { authenticate } = require('../middleware/auth.middleware');
const multer = require('multer');

const isProduction = process.env.NODE_ENV === 'production';
const AI_INFERENCE_URL = process.env.AI_INFERENCE_URL || (isProduction ? '' : 'http://127.0.0.1:8000');
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

const path = require('path');
const fs = require('fs');
const uploadsBase = path.join(__dirname, '../../uploads');
const detectionMediaDir = path.join(uploadsBase, 'detections');
if (!fs.existsSync(detectionMediaDir)) fs.mkdirSync(detectionMediaDir, { recursive: true });

// Serve detection media before auth so normal <img> tags can load saved heatmaps.
router.get('/media/:fileName', async (req, res) => {
  try {
    const fileName = String(req.params.fileName || '').trim();
    if (!fileName) return res.status(400).json({ error: 'fileName is required' });
    const safe = path.basename(fileName);
    const fullPath = path.resolve(detectionMediaDir, safe);
    const root = path.resolve(detectionMediaDir);
    if (!fullPath.startsWith(root)) return res.status(400).json({ error: 'Invalid path' });
    if (!fs.existsSync(fullPath)) return res.status(404).json({ error: 'Not found' });
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.sendFile(fullPath);
  } catch (err) {
    console.error('Detection media error:', err);
    return res.status(500).json({ error: 'Failed to load media' });
  }
});

function getAiInferenceUrl() {
  if (!AI_INFERENCE_URL) {
    throw new Error('AI_INFERENCE_URL is not configured');
  }
  return AI_INFERENCE_URL;
}

function formatDiseaseLabel(label) {
  if (!label) return 'Unknown disease';
  const clean = String(label).replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  if (clean.includes('  ')) return clean;
  return clean.replace(/\s*\*\s*/g, ' ').trim();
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

router.use(authenticate);

// GET /api/diseases?fieldId=
router.get('/', async (req, res) => {
  try {
    const detections = await prisma.diseaseDetection.findMany({
      where: { userId: req.user.id },
      include: { field: { select: { name: true, farmId: true } } },
      orderBy: { detectedAt: 'desc' }
    });
    // Augment detections with any persisted media URLs (overlay/input/transparent)
    const augmented = detections.map((d) => {
      const base = { ...d };
      const overlayFile = path.join(detectionMediaDir, `${d.id}-overlay.png`);
      const inputFile = path.join(detectionMediaDir, `${d.id}-input.png`);
      const transparentFile = path.join(detectionMediaDir, `${d.id}-transparent.png`);

      const heatmap = {};
      if (fs.existsSync(overlayFile)) heatmap.overlay_url = `/api/diseases/media/${encodeURIComponent(path.basename(overlayFile))}`;
      if (fs.existsSync(inputFile)) heatmap.input_url = `/api/diseases/media/${encodeURIComponent(path.basename(inputFile))}`;
      if (fs.existsSync(transparentFile)) heatmap.transparent_url = `/api/diseases/media/${encodeURIComponent(path.basename(transparentFile))}`;

      if (Object.keys(heatmap).length) base.heatmap = { ...(base.heatmap || {}), ...heatmap };
      return base;
    });

    res.json(augmented);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/diseases/detect — image upload → FastAPI plant disease inference
router.post('/detect', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Image file is required' });
    }

    const { fieldId } = req.body || {};

    const formData = new FormData();
    formData.append(
      'image',
      new Blob([req.file.buffer], { type: req.file.mimetype || 'image/jpeg' }),
      req.file.originalname || 'plant.jpg'
    );

    const inferResponse = await fetch(`${getAiInferenceUrl()}/plant-disease/predict`, {
      method: 'POST',
      body: formData,
    });

    if (!inferResponse.ok) {
      const details = await inferResponse.text();
      return res.status(502).json({ error: `Plant disease inference failed: ${details}` });
    }

    const inference = await inferResponse.json();
    const diseaseLabel = inference?.disease?.label;
    const plantLabel = inference?.plant?.label || 'Unknown';
    const confidence = Number(inference?.disease?.confidence || 0);
    const healthy = String(inference?.disease?.status || '').toLowerCase() === 'healthy' || isHealthyLabel(diseaseLabel);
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
        fieldId: fieldId || null,
        cropType: plantLabel,
        imagePath: null,
        isPrediction: true,
        diseaseName,
        confidence,
        severity,
        description,
        treatment,
      }
    });

    // Persist any returned heatmap/input images to disk using detection id
    try {
      const heat = inference?.heatmap || {};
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
      console.warn('Failed to persist detection media:', err.message);
    }

    res.status(201).json({
      ...detection,
      plant: inference?.plant,
      disease: inference?.disease,
      heatmap: inference?.heatmap,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
