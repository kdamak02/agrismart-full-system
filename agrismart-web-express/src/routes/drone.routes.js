const express = require('express');
const router = express.Router();
const prisma = require('../config/db');
const { authenticate } = require('../middleware/auth.middleware');

router.use(authenticate);

// GET /api/drones/flights?farmId=
router.get('/flights', async (req, res) => {
  try {
    const { farmId } = req.query;
    const flights = await prisma.droneFlight.findMany({
      where: farmId ? { farmId } : { farm: { userId: req.user.id } },
      include: { _count: { select: { anomalies: true } }, farm: { select: { name: true } } },
      orderBy: { createdAt: 'desc' }
    });
    res.json(flights);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/drones/flights/:id
router.get('/flights/:id', async (req, res) => {
  try {
    const flight = await prisma.droneFlight.findUnique({
      where: { id: req.params.id },
      include: { anomalies: true, farm: { select: { name: true } } }
    });
    res.json(flight);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/drones/flights
router.post('/flights', async (req, res) => {
  try {
    const flight = await prisma.droneFlight.create({ data: req.body });
    res.status(201).json(flight);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/drones/anomalies
router.get('/anomalies', async (req, res) => {
  try {
    const anomalies = await prisma.droneAnomaly.findMany({
      include: { flight: { select: { farmId: true, droneName: true } } },
      orderBy: { detectedAt: 'desc' },
      take: 50
    });
    res.json(anomalies);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
