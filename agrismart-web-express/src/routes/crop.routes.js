const express = require('express');
const router = express.Router();
const prisma = require('../config/db');
const { authenticate } = require('../middleware/auth.middleware');

router.use(authenticate);

// GET /api/crops/plans?farmId=
router.get('/plans', async (req, res) => {
  try {
    const { farmId } = req.query;
    const plans = await prisma.cropPlan.findMany({
      where: farmId ? { farmId } : { farm: { userId: req.user.id } },
      include: { farm: { select: { name: true } } },
      orderBy: { createdAt: 'desc' }
    });
    res.json(plans);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/crops/plans
router.post('/plans', async (req, res) => {
  try {
    const plan = await prisma.cropPlan.create({ data: req.body });
    res.status(201).json(plan);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/crops/plans/:id
router.put('/plans/:id', async (req, res) => {
  try {
    const plan = await prisma.cropPlan.update({
      where: { id: req.params.id },
      data: req.body
    });
    res.json(plan);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/crops/fields?farmId=
router.get('/fields', async (req, res) => {
  try {
    const { farmId } = req.query;
    const fields = await prisma.field.findMany({
      where: farmId ? { farmId } : { farm: { userId: req.user.id } },
      include: {
        farm: { select: { name: true, latitude: true, longitude: true } },
        cropPlans: {
          where: { year: new Date().getFullYear() },
          orderBy: { createdAt: 'desc' },
        },
        diseaseDetections: {
          orderBy: { detectedAt: 'desc' },
          take: 3,
        },
      },
    });
    res.json(fields);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/crops/fields/geojson?farmId=  —  GeoJSON FeatureCollection
router.get('/fields/geojson', async (req, res) => {
  try {
    const { farmId } = req.query;
    const fields = await prisma.field.findMany({
      where: farmId ? { farmId } : { farm: { userId: req.user.id } },
      include: {
        farm: { select: { name: true, latitude: true, longitude: true } },
        cropPlans: {
          where: { year: new Date().getFullYear() },
          orderBy: { createdAt: 'desc' },
        },
        diseaseDetections: {
          orderBy: { detectedAt: 'desc' },
          take: 3,
        },
      },
    });

    const features = fields
      .filter((f) => f.polygon && Array.isArray(f.polygon))
      .map((f) => ({
        type: 'Feature',
        properties: {
          id: f.id,
          name: f.name,
          area: f.area,
          soilType: f.soilType,
          cropType: f.cropType,
          ndvi: f.ndvi,
          ndwi: f.ndwi,
          status: f.status,
          color: f.color,
          farmName: f.farm.name,
          cropPlans: f.cropPlans,
          diseaseDetections: f.diseaseDetections,
        },
        geometry: {
          type: 'Polygon',
          coordinates: [f.polygon.map((pt) => [pt[1], pt[0]])], // [lng, lat]
        },
      }));

    res.json({ type: 'FeatureCollection', features });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
