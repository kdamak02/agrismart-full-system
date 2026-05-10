const express = require('express');
const router = express.Router();
const prisma = require('../config/db');
const { authenticate } = require('../middleware/auth.middleware');

router.use(authenticate);

// GET /api/farms
router.get('/', async (req, res) => {
  try {
    const farms = await prisma.farm.findMany({
      where: { userId: req.user.id },
      include: {
        fields: true,
        _count: { select: { sensors: true, irrigationZones: true, cropPlans: true } }
      }
    });
    res.json(farms);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/farms/:id
router.get('/:id', async (req, res) => {
  try {
    const farm = await prisma.farm.findFirst({
      where: { id: req.params.id, userId: req.user.id },
      include: { fields: true, sensors: true, irrigationZones: true }
    });
    if (!farm) return res.status(404).json({ error: 'Farm not found' });
    res.json(farm);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/farms
router.post('/', async (req, res) => {
  try {
    const farm = await prisma.farm.create({
      data: { ...req.body, userId: req.user.id }
    });
    res.status(201).json(farm);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/farms/:id
router.put('/:id', async (req, res) => {
  try {
    const farm = await prisma.farm.updateMany({
      where: { id: req.params.id, userId: req.user.id },
      data: req.body
    });
    res.json(farm);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/farms/:id/fields
router.post('/:id/fields', async (req, res) => {
  try {
    const field = await prisma.field.create({
      data: { ...req.body, farmId: req.params.id }
    });
    res.status(201).json(field);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
