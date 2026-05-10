/**
 * ML Predictor API
 * 
 * Interfaces with FastAPI U-Net model service for satellite patch predictions
 * Returns NDVI, NDWI, and Soil Health heatmaps
 */

import { ML_API_BASE_URL } from './config';

/**
 * Request: 256x256x5 satellite patch (Sentinel-2 bands: B2, B3, B4, B8, B11)
 * Response: 256x256x3 prediction map with channel stats
 */
export const mlPredictRequest = {
  patch: 'Array<number>, shape [256*256*5] or [[256][256][5]]',
  return_maps: 'boolean, default true',
};

/**
 * Prediction Response Schema
 */
export const mlPredictResponse = {
  model_name: 'string',
  input_shape: '[256, 256, 5]',
  output_shape: '[256, 256, 3]',
  channels: ['ndvi', 'ndwi', 'soil'],
  ndvi_stats: { min: 'number', max: 'number', mean: 'number' },
  ndwi_stats: { min: 'number', max: 'number', mean: 'number' },
  soil_stats: { min: 'number', max: 'number', mean: 'number' },
  prediction: 'Array<number> | null (if return_maps=true)',
  message: 'string',
};

/**
 * Reshape flat array to 3D nested array [256][256][5]
 * Required for Pydantic validation in FastAPI
 * Flat format: [(y*256 + x)*5 + c] -> Nested format: [y][x][c]
 * @param {number[]} flatArray - Flat array of length 256*256*5 = 327,680
 * @returns {number[][][]} Nested array [256][256][5] (height x width x channels)
 */
function reshapePatchTo3D(flatArray) {
  const patchSize = 256;
  const channels = 5;
  const nestedArray = [];

  // Create [height][width][channels] structure
  for (let y = 0; y < patchSize; y++) {
    const row = [];
    for (let x = 0; x < patchSize; x++) {
      const pixel = [];
      for (let c = 0; c < channels; c++) {
        const idx = (y * patchSize + x) * channels + c;
        pixel.push(flatArray[idx]);
      }
      row.push(pixel);
    }
    nestedArray.push(row);
  }

  return nestedArray;
}

/**
 * Predict from raw 256x256x5 satellite patch
 * @param {number[] | number[][][] } patchData - Flattened or shaped satellite data
 * @param {boolean} returnMaps - Include prediction array in response
 * @returns {Promise<Object>} Prediction with channel stats
 */
export async function predictFromPatch(patchData, returnMaps = true) {
  try {
    // Ensure data is in proper 3D format [256][256][5]
    let formattedPatch = patchData;
    
    // If flat array, reshape it
    if (Array.isArray(patchData) && patchData.length === 256 * 256 * 5) {
      // Check if it's flat (all numbers) vs nested (contains arrays)
      if (typeof patchData[0] === 'number') {
        formattedPatch = reshapePatchTo3D(patchData);
      }
    }

    const response = await fetch(`${ML_API_BASE_URL}/predict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        patch: formattedPatch,
        return_maps: returnMaps,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Prediction failed: ${response.statusText} - ${errorText}`);
    }

    return await response.json();
  } catch (error) {
    console.error('ML Predict Error:', error);
    throw error;
  }
}

/**
 * Upload a .npy file directly to FastAPI
 * @param {File} npyFile - Binary .npy file (256x256x5 satellite patch)
 * @param {boolean} returnMaps - Include prediction array in response
 * @returns {Promise<Object>} Prediction with channel stats and maps
 */
export async function predictFromNpyFile(npyFile, returnMaps = true) {
  try {
    const formData = new FormData();
    formData.append('file', npyFile);
    formData.append('return_maps', returnMaps);

    const response = await fetch(`${ML_API_BASE_URL}/predict/npy`, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`File upload prediction failed: ${response.statusText}`);
    }

    return await response.json();
  } catch (error) {
    console.error('ML File Predict Error:', error);
    throw error;
  }
}

/**
 * Health check for ML service
 * @returns {Promise<Object>} Service health status and model info
 */
export async function checkMLServiceHealth() {
  try {
    const response = await fetch(`${ML_API_BASE_URL}/health`);
    if (!response.ok) {
      throw new Error('ML service unavailable');
    }
    return await response.json();
  } catch (error) {
    console.error('ML Health Check Error:', error);
    throw error;
  }
}

/**
 * Generate random satellite patch for demo/testing
 * Mimics Sentinel-2 5-band data (B2, B3, B4, B8, B11)
 * @param {number} size - Patch dimension (default 256)
 * @returns {number[]} Flat array [256*256*5]
 */
export function generateRandomSatellitePatch(size = 256) {
  const data = [];
  for (let i = 0; i < size * size * 5; i++) {
    // Sentinel-2 bands have values 0-10000 (10-bit sensor)
    data.push(Math.random() * 10000);
  }
  return data;
}

/**
 * Convert flat array to 4D shape for visualization
 * @param {number[]} flatData - Flattened [256*256*5]
 * @param {number} h - Height (default 256)
 * @param {number} w - Width (default 256)
 * @param {number} c - Channels (default 5)
 * @returns {number[][][][]} Shaped [1][h][w][c]
 */
export function reshapePatch(flatData, h = 256, w = 256, c = 5) {
  const batch = [];
  for (let b = 0; b < 1; b++) {
    const heightMap = [];
    for (let y = 0; y < h; y++) {
      const widthMap = [];
      for (let x = 0; x < w; x++) {
        const channels = [];
        for (let ch = 0; ch < c; ch++) {
          const idx = ((b * h + y) * w + x) * c + ch;
          channels.push(flatData[idx] || 0);
        }
        widthMap.push(channels);
      }
      heightMap.push(widthMap);
    }
    batch.push(heightMap);
  }
  return batch;
}

/**
 * Extract single channel from prediction
 * @param {number[]} predictionFlat - Prediction array [256*256*3]
 * @param {number} channelIdx - Channel index (0=NDVI, 1=NDWI, 2=Soil)
 * @param {number} h - Height (default 256)
 * @param {number} w - Width (default 256)
 * @returns {number[][]} 2D array [h][w] for heatmap rendering
 */
export function extractChannel(predictionFlat, channelIdx, h = 256, w = 256) {
  const channel = [];
  for (let y = 0; y < h; y++) {
    const row = [];
    for (let x = 0; x < w; x++) {
      const idx = ((y * w + x) * 3) + channelIdx;
      row.push(predictionFlat[idx] || 0);
    }
    channel.push(row);
  }
  return channel;
}

/**
 * Calculate channel statistics from prediction
 * @param {number[]} predictionFlat - Prediction array [256*256*3]
 * @param {number} channelIdx - Channel index
 * @param {number} h - Height (default 256)
 * @param {number} w - Width (default 256)
 * @returns {Object} {min, max, mean, std}
 */
export function calculateChannelStats(predictionFlat, channelIdx, h = 256, w = 256) {
  const values = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = ((y * w + x) * 3) + channelIdx;
      values.push(predictionFlat[idx] || 0);
    }
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const std = Math.sqrt(
    values.reduce((a, v) => a + Math.pow(v - mean, 2), 0) / values.length
  );

  return { min, max, mean, std };
}

/**
 * Predict across field tiles and stitch together full field prediction
 * @param {Array} tiles - Array of {patch, row, col, bounds} objects
 * @param {Array} fieldPolygon - Field polygon coordinates [[lat, lon], ...]
 * @param {boolean} returnMaps - Include prediction array in response
 * @returns {Promise<Object>} Full field prediction with stats
 */
export async function predictFromTiles(tiles, fieldPolygon, returnMaps = true) {
  try {
    // Reshape each tile patch to 3D format
    const formattedTiles = tiles.map(tile => {
      let patchData = tile.patch;
      
      // Reshape if flat array
      if (Array.isArray(patchData) && patchData.length === 256 * 256 * 5) {
        if (typeof patchData[0] === 'number') {
          patchData = reshapePatchTo3D(patchData);
        }
      }
      
      return {
        patch: patchData,
        row: tile.row,
        col: tile.col,
        bounds: tile.bounds,
      };
    });

    console.log(`[ML API] Sending ${formattedTiles.length} tiles to /predict/tiled endpoint`);

    const response = await fetch(`${ML_API_BASE_URL}/predict/tiled`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tiles: formattedTiles,
        field_polygon: fieldPolygon,
        return_maps: returnMaps,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Tiled prediction failed: ${response.statusText} - ${errorText}`);
    }

    const result = await response.json();
    console.log('[ML API] Tiled prediction response received:', {
      model_name: result.model_name,
      tile_count: result.tile_count,
      field_bounds: result.field_bounds,
      has_full_prediction: !!result.full_prediction,
      full_prediction_shape: result.full_prediction ? `[${result.full_prediction.length}][${result.full_prediction[0]?.length}]` : 'null',
    });

    return result;
  } catch (error) {
    console.error('ML Tiled Predict Error:', error);
    throw error;
  }
}
