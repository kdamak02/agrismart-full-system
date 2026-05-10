/**
 * Satellite Data Generator
 * 
 * Generates realistic Sentinel-2 satellite patches based on field characteristics
 * Patterns are seeded by field ID to ensure consistency
 */

function seededRandom(seed) {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

function fieldHash(fieldId) {
  let hash = 0;
  for (let i = 0; i < fieldId.length; i++) {
    hash = ((hash << 5) - hash) + fieldId.charCodeAt(i);
    hash = hash & hash;
  }
  return Math.abs(hash);
}

/**
 * Generate NDVI-influenced satellite patch based on field metadata
 * @param {Object} field - Field object { id, crop: '', soil: '', irrigation: boolean, ndvi: number, health: 'good|fair|poor' }
 * @param {number} patchSize - Patch dimension (default 256)
 * @returns {number[]} Flat array [256*256*5] with Sentinel-2 bands
 */
export function generateFieldSatellitePatch(field, patchSize = 256) {
  const seed = fieldHash(field.id);
  
  // Map crop type and health to spectral signatures
  const cropFactors = {
    wheat: { ndvi: 0.65, ndwi: 0.4, blue: 3500, green: 4200, red: 2500, nir: 5200, swir: 1800 },
    corn: { ndvi: 0.72, ndwi: 0.45, blue: 3200, green: 4500, red: 2300, nir: 5800, swir: 1600 },
    rice: { ndvi: 0.68, ndwi: 0.65, blue: 3100, green: 4000, red: 2200, nir: 5500, swir: 1700 },
    cotton: { ndvi: 0.55, ndwi: 0.25, blue: 4000, green: 4800, red: 3200, nir: 4500, swir: 2200 },
    soybean: { ndvi: 0.62, ndwi: 0.35, blue: 3600, green: 4400, red: 2700, nir: 5400, swir: 1900 },
    vegetable: { ndvi: 0.58, ndwi: 0.30, blue: 3800, green: 4600, red: 3000, nir: 5100, swir: 2000 },
    fallow: { ndvi: 0.15, ndwi: -0.05, blue: 5200, green: 5400, red: 4800, nir: 3000, swir: 3200 },
  };

  const healthMultiplier = {
    excellent: 1.15,
    good: 1.0,
    fair: 0.85,
    poor: 0.65,
  };

  const soilFactors = {
    clay: { base: 0.95, ndvi_boost: 0.05, ndwi_boost: 0.15 },
    loam: { base: 1.0, ndvi_boost: 0.0, ndwi_boost: 0.0 },
    sandy: { base: 0.85, ndvi_boost: -0.05, ndwi_boost: -0.1 },
    silt: { base: 0.92, ndvi_boost: 0.02, ndwi_boost: 0.05 },
  };

  // Get base spectral signature
  const cropType = field.cropType?.toLowerCase() || 'fallow';
  const signature = cropFactors[cropType] || cropFactors.fallow;
  
  // Apply health modifier
  const healthLevel = field.healthStatus || 'good';
  const health = healthMultiplier[healthLevel] || 1.0;

  // Apply soil modifier
  const soil = soilFactors[field.soilType?.toLowerCase()] || soilFactors.loam;

  // Adjust for irrigation
  const waterBoost = field.irrigation ? 1.2 : 0.9;

  // Calculate base values for each band
  const baseValues = {
    blue: signature.blue * health * soil.base,
    green: signature.green * health * soil.base,
    red: signature.red * health * soil.base,
    nir: (signature.nir * health * soil.base + signature.nir * soil.ndvi_boost * 1000) * waterBoost,
    swir: signature.swir * health * soil.base,
  };

  // Generate patch with spatial variation
  const patch = [];
  const numHotspots = 2 + Math.floor(seededRandom(seed) * 3);
  
  for (let i = 0; i < numHotspots; i++) {
    // Random hotspot centers
    const x = Math.floor(seededRandom(seed + i * 0.5) * patchSize);
    const y = Math.floor(seededRandom(seed + i * 0.7) * patchSize);
    const intensity = (seededRandom(seed + i * 0.9) - 0.5) * 0.3;
    const radius = 30 + seededRandom(seed + i * 1.1) * 50;
    
    for (let py = 0; py < patchSize; py++) {
      for (let px = 0; px < patchSize; px++) {
        const distToSpot = Math.sqrt((px - x) ** 2 + (py - y) ** 2);
        const spotInfluence = Math.exp(-((distToSpot / radius) ** 2)) * intensity;
        
        const idx = (py * patchSize + px) * 5;
        
        // Add spatial noise
        const noise = seededRandom(seed + py * 100 + px) - 0.5;
        const mult = 1 + spotInfluence + noise * 0.05;
        
        patch[idx + 0] = Math.max(0, baseValues.blue * mult);      // B2 (Blue)
        patch[idx + 1] = Math.max(0, baseValues.green * mult);     // B3 (Green)
        patch[idx + 2] = Math.max(0, baseValues.red * mult);       // B4 (Red)
        patch[idx + 3] = Math.max(0, baseValues.nir * mult);       // B8 (NIR)
        patch[idx + 4] = Math.max(0, baseValues.swir * mult);      // B11 (SWIR)
      }
    }
  }

  // Ensure we have correct length
  while (patch.length < patchSize * patchSize * 5) {
    patch.push(0);
  }

  return patch.slice(0, patchSize * patchSize * 5);
}

/**
 * Generate enhanced patch based on NDVI value
 * Higher NDVI = healthier vegetation = more NIR reflection
 * @param {Object} field - Field with { id, ndvi, ndwi, cropType, soilType, irrigation, healthStatus }
 * @param {number} patchSize - Patch dimension
 * @returns {number[]} Sentinel-2 patch [256*256*5]
 */
export function generateFieldPatchFromNDVI(field, patchSize = 256) {
  const seed = fieldHash(field.id);
  
  // NDVI-based signatures
  const ndvi = field.ndvi || 0.5;
  const ndwi = field.ndwi || 0.4;
  
  // Derive band values from NDVI
  // NDVI = (NIR - RED) / (NIR + RED + epsilon)
  // For simplicity, estimate bands from NDVI
  
  const redBase = 3000 * (1 - ndvi); // Red decreases as vegetation increases
  const nirBase = 5000 + (ndvi * 3000); // NIR increases with vegetation
  const blueBase = 3500 + (1 - ndvi) * 1500;
  const greenBase = 4000 + (ndvi * 1000);
  const swirBase = 2000 - (ndvi * 500); // SWIR decreases with vegetation
  
  const patch = [];
  
  for (let py = 0; py < patchSize; py++) {
    for (let px = 0; px < patchSize; px++) {
      const noise = seededRandom(seed + py * px) - 0.5;
      const mult = 1 + noise * 0.08;
      
      const idx = (py * patchSize + px) * 5;
      
      patch[idx + 0] = Math.max(0, blueBase * mult);
      patch[idx + 1] = Math.max(0, greenBase * mult);
      patch[idx + 2] = Math.max(0, redBase * mult);
      patch[idx + 3] = Math.max(0, nirBase * mult);
      patch[idx + 4] = Math.max(0, swirBase * mult);
    }
  }
  
  return patch;
}

/**
 * Generate patch based on geographic coordinates
 * Can be extended to fetch real Sentinel-2 data from APIs
 * @param {number} latitude - Field latitude
 * @param {number} longitude - Field longitude  
 * @param {Object} field - Field metadata
 * @param {number} patchSize - Patch dimension
 * @returns {number[]} Sentinel-2 patch
 */
export function generatePatchFromCoordinates(latitude, longitude, field, patchSize = 256) {
  // Hash coordinates to create deterministic but varied patches
  const coordHash = Math.abs(
    Math.sin(latitude * 12.9898 + longitude * 78.233) * 43758.5453
  );
  
  // Simulate seasonal variation based on latitude and field data
  const baseNDVI = field.ndvi || 0.5;
  const seasonalBoost = Math.sin((Date.now() / 1000 / 86400) * 2 * Math.PI) * 0.15;
  const adjustedNDVI = Math.max(0, Math.min(1, baseNDVI + seasonalBoost));
  
  const adjustedField = {
    ...field,
    ndvi: adjustedNDVI,
  };
  
  return generateFieldPatchFromNDVI(adjustedField, patchSize);
}

/**
 * Batch generate patches for multiple fields
 * @param {Array} fields - Array of field objects
 * @returns {Object} Map of fieldId -> patch array
 */
export function generatePatchesForFields(fields) {
  const patches = {};
  
  fields.forEach(field => {
    patches[field.id] = generateFieldPatchFromNDVI(field, 256);
  });
  
  return patches;
}

/**
 * Get field characteristics from coordinates (simplified)
 * In production, query a database or map service
 * @param {number} latitude
 * @param {number} longitude  
 * @returns {Object} Field characteristics
 */
export function inferFieldCharacteristics(latitude, longitude) {
  // Simple hash-based inference for demo
  const hash = Math.abs(
    Math.sin(latitude * 12.9898 + longitude * 78.233) * 43758.5453
  );
  
  const crops = ['wheat', 'corn', 'rice', 'cotton', 'soybean', 'vegetable', 'fallow'];
  const soils = ['clay', 'loam', 'sandy', 'silt'];
  
  return {
    cropType: crops[Math.floor(hash * crops.length) % crops.length],
    soilType: soils[Math.floor((hash * 0.7) * soils.length) % soils.length],
    irrigation: (hash % 3) === 0,
  };
}
