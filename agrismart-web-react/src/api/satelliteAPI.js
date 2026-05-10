/**
 * Satellite Data Fetcher
 * 
 * Active retrieval flow is backend-first:
 * - Express /api/satellite/fetch (provider chain managed server-side)
 * - Local synthetic fallback if backend is unavailable
 */

import { API_BASE_URL } from './config';

/**
 * Fetch Satellite Data via Express Backend Proxy
 * Backend manages provider chain and authentication server-side
 * @param {number} latitude - Field latitude
 * @param {number} longitude - Field longitude
 * @param {number} radius - Search radius in meters (default 500m)
 * @param {string} fieldId - Field ID for logging
 * @returns {Promise<{data:number[], source:string}|null>} satellite patch + source
 */
export async function fetchSatellitePatchFromBackend(latitude, longitude, radius = 500, fieldId) {
  try {
    const backendUrl = API_BASE_URL;
    const token = localStorage.getItem('agrismart_token'); // Get JWT from localStorage

    if (!token) {
      console.warn('Not authenticated. Cannot fetch satellite data via proxy.');
      return null;
    }

    // Call backend proxy endpoint
    const response = await fetch(`${backendUrl}/api/satellite/fetch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({
        latitude,
        longitude,
        radius,
        fieldId,
      }),
    });

    if (!response.ok) {
      console.error('Backend satellite proxy error:', response.status);
      return null;
    }

    const result = await response.json();

    if (Array.isArray(result?.data) && result.data.length > 0) {
      console.log(`[Satellite via Backend] Source: ${result.source || 'unknown'} | ${result.message || 'data ready'}`);
      return {
        data: result.data,
        source: result.source || 'backend',
      };
    }

    return null;

  } catch (error) {
    console.error('Backend satellite fetch error:', error.message);
    return null;
  }
}

// Real imagery providers are handled server-side in /api/satellite/fetch.

/**
 * Fallback: Generate synthetic Sentinel-2 data
 * Used when APIs are unavailable
 * @param {number} latitude
 * @param {number} longitude
 * @param {Object} field - Field data with crop, soil, irrigation
 * @returns {number[]} Synthetic patch [256*256*5]
 */
export function generateSyntheticSentinel2(latitude, longitude, field = {}) {
  // Hash coordinates for deterministic generation
  const coordHash =
    Math.abs(Math.sin(latitude * 12.9898 + longitude * 78.233) * 43758.5453) % 1;

  // Determine crop from location hash if not provided
  const crops = ['wheat', 'corn', 'rice', 'cotton', 'soybean'];
  const crop = field.cropType || crops[Math.floor(coordHash * crops.length)];

  // Base spectral signatures for each crop
  const signatures = {
    wheat: { b2: 3500, b3: 4200, b4: 2500, b8: 5200, b11: 1800 },
    corn: { b2: 3200, b3: 4500, b4: 2300, b8: 5800, b11: 1600 },
    rice: { b2: 3100, b3: 4000, b4: 2200, b8: 5500, b11: 1700 },
    cotton: { b2: 4000, b3: 4800, b4: 3200, b8: 4500, b11: 2200 },
    soybean: { b2: 3600, b3: 4400, b4: 2700, b8: 5400, b11: 1900 },
  };

  const sig = signatures[crop] || signatures.wheat;

  // Generate 256×256×5 patch
  const patch = [];
  for (let i = 0; i < 256 * 256 * 5; i += 5) {
    // Add spatial noise
    const noise = Math.sin(i * 0.001) * 0.1;
    patch[i + 0] = Math.max(0, sig.b2 * (1 + noise));
    patch[i + 1] = Math.max(0, sig.b3 * (1 + noise));
    patch[i + 2] = Math.max(0, sig.b4 * (1 + noise));
    patch[i + 3] = Math.max(0, sig.b8 * (1 + noise));
    patch[i + 4] = Math.max(0, sig.b11 * (1 + noise));
  }

  return patch;
}

/**
 * Intelligent satellite data fetcher
 * Uses backend provider chain first, then local synthetic fallback
 * @param {number} latitude
 * @param {number} longitude
 * @param {Object} field - Field metadata
 * @returns {Promise<{data: number[], source: string}>}
 */
export async function fetchSatelliteData(latitude, longitude, field = {}) {
  // Try backend first (backend resolves best available source automatically)
  const backendData = await fetchSatellitePatchFromBackend(latitude, longitude, 500, field.id);
  if (backendData?.data) {
    return backendData;
  }

  // Fallback to synthetic (always available)
  console.log('Using local synthetic satellite data (backend unavailable)');

  return {
    data: generateSyntheticSentinel2(latitude, longitude, field),
    source: 'synthetic',
  };
}

/**
 * Batch fetch satellite data for multiple field coordinates
 * @param {Array} fields - Field objects with polygon coordinates
 * @returns {Promise<Object>} Map of fieldId -> {data, source}
 */
export async function fetchBatchSatelliteData(fields) {
  const results = {};

  const promises = fields.map(async (field) => {
    const [lat, lon] = field.polygon?.[0] || [35.5, 10.5];
    const result = await fetchSatelliteData(lat, lon, field);
    results[field.id] = result;
  });

  await Promise.all(promises);
  return results;
}

/**
 * Check if APIs are available (for UI indication)
 * @returns {Promise<Object>} availability info from backend
 */
export async function checkSatelliteAPIs() {
  const backendUrl = API_BASE_URL;
  const token = localStorage.getItem('agrismart_token');

  if (!token) {
    return { backend: false, synthetic: true, sources: [] };
  }

  try {
    const response = await fetch(`${backendUrl}/api/satellite/info`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      return { backend: false, synthetic: true, sources: [] };
    }

    const info = await response.json();
    return {
      backend: true,
      synthetic: true,
      sources: info.sources || [],
      note: info.note,
    };
  } catch {
    return { backend: false, synthetic: true, sources: [] };
  }
}
