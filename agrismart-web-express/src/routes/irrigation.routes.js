const express = require('express');
const router = express.Router();
const prisma = require('../config/db');
const { authenticate } = require('../middleware/auth.middleware');

router.use(authenticate);

// GET /api/irrigation/zones?farmId=
router.get('/zones', async (req, res) => {
  try {
    const { farmId } = req.query;
    const zones = await prisma.irrigationZone.findMany({
      where: farmId ? { farmId } : { farm: { userId: req.user.id } },
      include: { sensors: true, _count: { select: { irrigationLogs: true, schedules: true } } }
    });
    res.json(zones);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/irrigation/zones/:id
router.get('/zones/:id', async (req, res) => {
  try {
    const zone = await prisma.irrigationZone.findUnique({
      where: { id: req.params.id },
      include: { sensors: true, irrigationLogs: { orderBy: { startedAt: 'desc' }, take: 20 }, schedules: true }
    });
    res.json(zone);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/irrigation/zones
router.post('/zones', async (req, res) => {
  try {
    const zone = await prisma.irrigationZone.create({ data: req.body });
    res.status(201).json(zone);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/irrigation/zones/:id/toggle
router.put('/zones/:id/toggle', async (req, res) => {
  try {
    const zone = await prisma.irrigationZone.findUnique({ where: { id: req.params.id } });
    const newStatus = zone.status === 'ACTIVE' ? 'IDLE' : 'ACTIVE';
    const updated = await prisma.irrigationZone.update({
      where: { id: req.params.id },
      data: { status: newStatus }
    });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/irrigation/logs?farmId=
router.get('/logs', async (req, res) => {
  try {
    const logs = await prisma.irrigationLog.findMany({
      where: { zone: { farm: { userId: req.user.id } } },
      include: { zone: { select: { name: true, cropType: true } } },
      orderBy: { startedAt: 'desc' },
      take: 50
    });
    res.json(logs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/irrigation/sensors?farmId=
router.get('/sensors', async (req, res) => {
  try {
    const { farmId } = req.query;
    const sensors = await prisma.sensor.findMany({
      where: farmId ? { farmId } : { farm: { userId: req.user.id } },
      orderBy: { lastReading: 'desc' }
    });
    res.json(sensors);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/irrigation/schedules
router.post('/schedules', async (req, res) => {
  try {
    const schedule = await prisma.irrigationSchedule.create({ data: req.body });
    res.status(201).json(schedule);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
