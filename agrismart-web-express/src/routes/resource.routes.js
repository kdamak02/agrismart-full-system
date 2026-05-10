const express = require('express');
const router = express.Router();
const prisma = require('../config/db');
const { authenticate } = require('../middleware/auth.middleware');

router.use(authenticate);

function parsePositiveInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return parsed;
}

// GET /api/resources?farmId=&type=&page=&pageSize=
router.get('/', async (req, res) => {
  try {
    const { farmId, type } = req.query;
    const page = parsePositiveInt(req.query.page, 1);
    const pageSize = Math.min(parsePositiveInt(req.query.pageSize, 25), 200);

    const where = { farm: { userId: req.user.id } };
    if (farmId) where.farmId = farmId;
    if (type) where.type = type;

    const skip = (page - 1) * pageSize;
    const [totalItems, resources] = await Promise.all([
      prisma.resourceUsage.count({ where }),
      prisma.resourceUsage.findMany({
        where,
        include: { farm: { select: { name: true } } },
        orderBy: { appliedDate: 'desc' },
        skip,
        take: pageSize,
      }),
    ]);

    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    res.json({
      data: resources,
      pagination: {
        page,
        pageSize,
        totalItems,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/resources/summary?farmId=
router.get('/summary', async (req, res) => {
  try {
    const { farmId } = req.query;
    const where = { farm: { userId: req.user.id } };
    if (farmId) where.farmId = farmId;

    const grouped = await prisma.resourceUsage.groupBy({
      by: ['type'],
      where,
      _sum: {
        totalCost: true,
        quantity: true,
      },
      _count: {
        _all: true,
      },
    });

    const summary = grouped.map((row) => ({
      type: row.type,
      totalCost: Number(row._sum.totalCost || 0),
      totalQuantity: Number(row._sum.quantity || 0),
      count: Number(row._count._all || 0),
    }));

    res.json(summary);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/resources
router.post('/', async (req, res) => {
  try {
    const resource = await prisma.resourceUsage.create({ data: req.body });
    res.status(201).json(resource);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
