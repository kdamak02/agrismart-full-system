const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth.middleware');

const isProduction = process.env.NODE_ENV === 'production';
const AI_INFERENCE_URL = process.env.AI_INFERENCE_URL || (isProduction ? '' : 'http://127.0.0.1:8000');

function getAiInferenceUrl() {
  if (!AI_INFERENCE_URL) {
    throw new Error('AI_INFERENCE_URL is not configured');
  }
  return AI_INFERENCE_URL;
}

router.use(authenticate);

async function parseUpstreamError(response) {
  const raw = await response.text();
  try {
    const parsed = JSON.parse(raw);
    return parsed.detail || parsed.error || raw;
  } catch (_) {
    return raw;
  }
}

router.get('/meta', async (req, res) => {
  try {
    const upstream = await fetch(`${getAiInferenceUrl()}/fertilizer/meta`);
    if (!upstream.ok) {
      const details = await parseUpstreamError(upstream);
      return res.status(502).json({ error: `Fertilizer meta fetch failed: ${details}` });
    }

    const data = await upstream.json();
    return res.json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to fetch fertilizer metadata' });
  }
});

router.post('/recommend', async (req, res) => {
  try {
    const payload = req.body || {};
    const requiredFields = [
      'crop_type',
      'region',
      'governorate',
      'soil_type',
      'soil_n',
      'soil_p',
      'soil_k',
    ];

    const missing = requiredFields.filter((key) => payload[key] === undefined || payload[key] === null || payload[key] === '');
    if (missing.length > 0) {
      return res.status(400).json({ error: `Missing required fields: ${missing.join(', ')}` });
    }

    const upstream = await fetch(`${getAiInferenceUrl()}/fertilizer/recommend`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!upstream.ok) {
      const details = await parseUpstreamError(upstream);
      return res.status(upstream.status).json({ error: details });
    }

    const data = await upstream.json();
    return res.json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Fertilizer recommendation failed' });
  }
});

module.exports = router;
