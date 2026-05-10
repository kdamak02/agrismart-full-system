const express = require('express');
const GeoTIFF = require('geotiff');
const router = express.Router();
const { authenticate } = require('../middleware/auth.middleware');

router.use(authenticate);

// POST /api/satellite/fetch
// Retrieves satellite patch through server-side provider chain
router.post('/fetch', async (req, res) => {
  try {
    const { latitude, longitude, radius = 1000, fieldId } = req.body;

    if (!latitude || !longitude) {
      return res.status(400).json({
        error: 'Missing required parameters: latitude, longitude'
      });
    }

    console.log(`[Satellite API] Fetch request for (${latitude}, ${longitude}) field=${fieldId || 'n/a'}`);

    // Provider chain #1: Sentinel Hub Process API (real pixel patch)
    const sentinelData = await fetchSentinelHubPatch(latitude, longitude, radius);
    if (sentinelData?.length) {
      return res.status(200).json({
        data: sentinelData,
        source: 'sentinel-hub',
        message: 'Retrieved 5-band satellite patch from Sentinel Hub',
        bounds: { latitude, longitude, radius },
      });
    }

    // Provider chain #2: Earth Search scene discovery + metadata-conditioned fallback
    const earthSearchData = await fetchEarthSearchBasedPatch(latitude, longitude, radius);
    if (earthSearchData?.length) {
      return res.status(200).json({
        data: earthSearchData,
        source: 'earth-search-fallback',
        message: 'Using Earth Search scene metadata fallback patch',
        bounds: { latitude, longitude, radius },
      });
    }

    console.log('[Satellite API] Provider chain unavailable, using synthetic fallback');

    // Final fallback: generate synthetic data
    const synthetic = generateSyntheticLandsat8(latitude, longitude);
    return res.status(200).json({
      data: synthetic,
      source: 'synthetic',
      message: 'Generated synthetic Landsat-8 data (all satellite APIs unavailable)',
      bounds: { latitude, longitude, radius }
    });

  } catch (error) {
    console.error('[Satellite API] Error:', error.message);
    
    // Final fallback - synthetic data
    const synthetic = generateSyntheticLandsat8(latitude || 35.5, longitude || 10.5);
    return res.status(200).json({
      data: synthetic,
      source: 'synthetic',
      message: 'Generated synthetic Landsat-8 data due to API error',
      error: error.message
    });
  }
});

// GET /api/satellite/info
// Get info about available satellite data sources
router.get('/info', (req, res) => {
  res.json({
    sources: [
      {
        name: 'Sentinel Hub Process API',
        description: 'Primary provider (real 5-band pixel patch: B02,B03,B04,B08,B11)',
        status: 'primary',
        url: 'https://services.sentinel-hub.com/'
      },
      {
        name: 'Earth Search STAC',
        description: 'Secondary provider for scene metadata fallback',
        status: 'fallback',
        url: 'https://earth-search.aws.element84.com/'
      },
      {
        name: 'Synthetic',
        description: 'Realistic AI-generated data (always available)',
        status: 'fallback',
        url: 'local'
      }
    ],
    note: 'API tries Sentinel Hub → Earth Search fallback → Synthetic',
    required_env: ['SENTINEL_HUB_CLIENT_ID', 'SENTINEL_HUB_CLIENT_SECRET']
  });
});

function withTimeout(ms = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { controller, timer };
}

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function makeBbox(latitude, longitude, radiusMeters = 1000) {
  const latOffset = radiusMeters / 111000;
  const lonOffset = radiusMeters / (111000 * Math.cos((latitude * Math.PI) / 180));
  return [
    longitude - lonOffset,
    latitude - latOffset,
    longitude + lonOffset,
    latitude + latOffset,
  ];
}

let cachedSentinelToken = null;
let cachedSentinelTokenExpiryMs = 0;

async function getSentinelAccessToken(clientId, clientSecret) {
  const now = Date.now();
  if (cachedSentinelToken && now < cachedSentinelTokenExpiryMs) {
    return cachedSentinelToken;
  }

  const tokenBody = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret,
  });

  const tokenTimeout = withTimeout(8000);
  const tokenResponse = await fetch('https://services.sentinel-hub.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: tokenBody,
    signal: tokenTimeout.controller.signal,
  });
  clearTimeout(tokenTimeout.timer);

  if (!tokenResponse.ok) {
    console.log('[Sentinel Hub] Token request failed:', tokenResponse.status);
    return null;
  }

  const tokenJson = await tokenResponse.json();
  const accessToken = tokenJson?.access_token;
  if (!accessToken) {
    console.log('[Sentinel Hub] Token response missing access token');
    return null;
  }

  const expiresInSec = Number(tokenJson?.expires_in || 3600);
  cachedSentinelToken = accessToken;
  cachedSentinelTokenExpiryMs = Date.now() + Math.max(60, expiresInSec - 60) * 1000;
  return cachedSentinelToken;
}

// ─── Sentinel Hub (Primary: real 5-band pixel patch) ─────────────
async function fetchSentinelHubPatch(latitude, longitude, radius = 1000) {
  try {
    const clientId = process.env.SENTINEL_HUB_CLIENT_ID;
    const clientSecret = process.env.SENTINEL_HUB_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      console.log('[Sentinel Hub] Missing credentials in environment');
      return null;
    }

    const accessToken = await getSentinelAccessToken(clientId, clientSecret);
    if (!accessToken) {
      return null;
    }

    const bbox = makeBbox(latitude, longitude, radius);
    const now = new Date();
    const from = new Date(now.getTime() - 20 * 24 * 60 * 60 * 1000);

    const payload = {
      input: {
        bounds: {
          bbox,
          properties: { crs: 'http://www.opengis.net/def/crs/EPSG/0/4326' },
        },
        data: [
          {
            type: 'sentinel-2-l2a',
            dataFilter: {
              timeRange: {
                from: from.toISOString(),
                to: now.toISOString(),
              },
              maxCloudCoverage: 35,
            },
            processing: {
              upsampling: 'BILINEAR',
              downsampling: 'BILINEAR',
            },
          },
        ],
      },
      output: {
        width: 256,
        height: 256,
        responses: [
          {
            identifier: 'default',
            format: { type: 'image/tiff' },
          },
        ],
      },
      evalscript: `
        //VERSION=3
        function setup() {
          return {
            input: [{ bands: ["B02", "B03", "B04", "B08", "B11"], units: "REFLECTANCE" }],
            output: { bands: 5, sampleType: "FLOAT32" }
          };
        }
        function evaluatePixel(sample) {
          return [sample.B02, sample.B03, sample.B04, sample.B08, sample.B11];
        }
      `,
    };

    const processTimeout = withTimeout(15000);
    const response = await fetch('https://services.sentinel-hub.com/api/v1/process', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
      signal: processTimeout.controller.signal,
    });
    clearTimeout(processTimeout.timer);

    if (!response.ok) {
      console.log('[Sentinel Hub] Process API error:', response.status);
      return null;
    }

    const tiffBuffer = await response.arrayBuffer();
    const tiff = await GeoTIFF.fromArrayBuffer(tiffBuffer);
    const image = await tiff.getImage();
    const rasters = await image.readRasters({ interleave: true });

    if (!rasters || rasters.length !== 256 * 256 * 5) {
      console.log('[Sentinel Hub] Unexpected decoded raster length:', rasters?.length || 0);
      return null;
    }

    return Array.from(rasters, clamp01);
  } catch (error) {
    console.error('[Sentinel Hub] Error:', error.message);
    return null;
  }
}

// ─── Earth Search STAC (secondary metadata-based fallback) ──────
async function fetchEarthSearchBasedPatch(latitude, longitude, radius = 1000, daysBack = 45) {
  try {
    const bbox = makeBbox(latitude, longitude, radius);
    const now = new Date();
    const from = new Date(now.getTime() - daysBack * 24 * 60 * 60 * 1000);

    const timeout = withTimeout(8000);
    const response = await fetch('https://earth-search.aws.element84.com/v1/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        collections: ['sentinel-2-l2a'],
        bbox,
        datetime: `${from.toISOString()}/${now.toISOString()}`,
        query: { 'eo:cloud_cover': { lt: 35 } },
        limit: 1,
      }),
      signal: timeout.controller.signal,
    });
    clearTimeout(timeout.timer);

    if (!response.ok) {
      console.log('[Earth Search] Search failed:', response.status);
      return null;
    }

    const data = await response.json();
    const feature = data?.features?.[0];
    if (!feature) {
      console.log('[Earth Search] No scenes found');
      return null;
    }

    return generateRealisticPatchFromMetadata(feature.properties, latitude, longitude);

  } catch (error) {
    console.error('[Earth Search] Error:', error.message);
    return null;
  }
}

// ─── Generate realistic patch from scene metadata fallback ─────────
function generateRealisticPatchFromMetadata(metadata, latitude, longitude) {
  // Use metadata to create more realistic synthetic data
  const size = 256;
  const bands = 5;
  const result = new Array(size * size * bands);

  // Determine land cover type from location
  const locationHash = Math.abs(Math.sin(latitude * 12.9898 + longitude * 78.233) * 43758.5453) % 1;
  
  // Cloud cover factor (if available)
  const cloudCover = metadata?.cloud_cover || metadata?.cloudCover || metadata?.['Cloud Cover'] || 0;
  const cloudInfluence = Math.min(cloudCover / 100, 0.7); // Up to 70% brightness from clouds

  // Base reflectance values for different cover types
  let baseSignature = {
    b2: 0.08,  // Blue
    b3: 0.10,  // Green
    b4: 0.07,  // Red
    b8: 0.30,  // NIR (vegetation strong signal)
    b11: 0.15  // SWIR
  };

  // Adjust based on location (urban, agriculture, forest, water)
  if (locationHash < 0.25) {
    // Urban/built-up
    baseSignature = { b2: 0.10, b3: 0.11, b4: 0.09, b8: 0.18, b11: 0.18 };
  } else if (locationHash < 0.5) {
    // Agricultural/grassland
    baseSignature = { b2: 0.05, b3: 0.08, b4: 0.06, b8: 0.35, b11: 0.12 };
  } else if (locationHash < 0.75) {
    // Forest
    baseSignature = { b2: 0.04, b3: 0.06, b4: 0.04, b8: 0.42, b11: 0.10 };
  } else {
    // Water
    baseSignature = { b2: 0.08, b3: 0.09, b4: 0.05, b8: 0.08, b11: 0.05 };
  }

  for (let i = 0; i < size * size; i++) {
    const x = i % size;
    const y = Math.floor(i / size);

    // Multiple noise patterns for spatial variation
    const baseNoise = Math.sin(x / 30) * Math.cos(y / 25) + Math.sin(y / 40) * Math.cos(x / 35);
    const fineNoise = Math.sin(x / 8) * Math.cos(y / 12) * 0.3;
    const randomNoise = Math.random() * 0.08;
    const totalNoise = baseNoise * 0.05 + fineNoise + randomNoise;

    // Cloud pixels (higher brightness)
    const isCloud = (Math.sin(i * 0.001) + Math.cos(i * 0.002)) > 1 && Math.random() < cloudInfluence;
    const cloudBrightness = isCloud ? 0.9 : 1.0;

    result[i * bands + 0] = Math.max(0.02, Math.min(0.15, (baseSignature.b2 + totalNoise * 0.03) * cloudBrightness));
    result[i * bands + 1] = Math.max(0.04, Math.min(0.18, (baseSignature.b3 + totalNoise * 0.03) * cloudBrightness));
    result[i * bands + 2] = Math.max(0.02, Math.min(0.20, (baseSignature.b4 + totalNoise * 0.05) * cloudBrightness));
    result[i * bands + 3] = Math.max(0.10, Math.min(0.50, (baseSignature.b8 + totalNoise * 0.08) * cloudBrightness * 0.8));
    result[i * bands + 4] = Math.max(0.03, Math.min(0.30, (baseSignature.b11 + totalNoise * 0.05) * cloudBrightness * 0.9));
  }

  console.log('[Metadata-Based] Generated realistic 5-band fallback patch');
  return result;
}

// ─── Generate synthetic Landsat-8 data as final fallback ─────────
function generateSyntheticLandsat8(latitude, longitude) {
  // Create 256x256x5 array (5 bands: B2, B3, B4, B8, B11)
  // These represent Blue, Green, Red, NIR, SWIR in normalized 0-1 range
  const size = 256;
  const bands = 5;
  const result = new Array(size * size * bands);

  // Create realistic variation patterns
  // Different regions of the field represent different vegetation density
  
  for (let i = 0; i < size * size; i++) {
    const x = i % size;
    const y = Math.floor(i / size);

    // Create multiple noise patterns for realism
    const baseNoise = Math.sin(x / 30) * Math.cos(y / 25) + Math.sin(y / 40) * Math.cos(x / 35);
    const fineNoise = Math.sin(x / 8) * Math.cos(y / 12) * 0.3;
    const randomNoise = Math.random() * 0.08;
    const totalNoise = baseNoise * 0.05 + fineNoise + randomNoise;

    // Landsat-8 typical surface reflectance ranges (normalized to 0-1)
    // More realistic values based on typical agricultural scenes
    
    // B2 (Blue): 0.03-0.08 typical, let's use 0.05-0.12
    result[i * bands + 0] = Math.max(0.05, Math.min(0.12, 0.085 + totalNoise * 0.03));

    // B3 (Green): 0.05-0.15 typical
    result[i * bands + 1] = Math.max(0.05, Math.min(0.15, 0.10 + totalNoise * 0.03));

    // B4 (Red): 0.02-0.12 typical, varies with vegetation
    result[i * bands + 2] = Math.max(0.02, Math.min(0.15, 0.08 + totalNoise * 0.05));

    // B8 (NIR): 0.15-0.45 typical, much higher for vegetation
    // This is where vegetation strongly absorbs vs reflects
    const nirBase = 0.25 + totalNoise * 0.08;
    result[i * bands + 3] = Math.max(0.15, Math.min(0.50, nirBase));

    // B11 (SWIR): 0.05-0.25 typical
    const swirBase = 0.15 + totalNoise * 0.05;
    result[i * bands + 4] = Math.max(0.05, Math.min(0.25, swirBase));
  }

  console.log('[Synthetic Data] Generated 256x256x5 Landsat-8 patch with realistic reflectance values');
  return result;
}

module.exports = router;
