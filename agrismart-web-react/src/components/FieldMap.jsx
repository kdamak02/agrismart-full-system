import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { MapContainer, TileLayer, Polygon, Tooltip, useMap, ZoomControl } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { fetchSatelliteData } from '../api/satelliteAPI';
import { predictFromPatch, predictFromTiles } from '../api/mlPredictor';

// ─── NDVI → color (red-yellow-green gradient) ──────────────
function ndviColor(v) {
  if (v == null) return '#9ca3af';
  const t = Math.max(0, Math.min(1, v));
  if (t < 0.5) {
    const p = t / 0.5;
    const r = 239 + (250 - 239) * p;
    const g = 68 + (204 - 68) * p;
    const b = 68 + (21 - 68) * p;
    return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
  }
  const p = (t - 0.5) / 0.5;
  const r = 250 + (34 - 250) * p;
  const g = 204 + (197 - 204) * p;
  const b = 21 + (94 - 21) * p;
  return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
}

// ─── NDWI → color (tan-cyan-blue gradient) ─────────────────
function ndwiColor(v) {
  if (v == null) return '#9ca3af';
  const t = Math.max(0, Math.min(1, v));
  if (t < 0.5) {
    const p = t / 0.5;
    const r = 217 + (6 - 217) * p;
    const g = 172 + (182 - 172) * p;
    const b = 119 + (212 - 119) * p;
    return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
  }
  const p = (t - 0.5) / 0.5;
  const r = 6 + (37 - 6) * p;
  const g = 182 + (99 - 182) * p;
  const b = 212 + (235 - 212) * p;
  return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
}

// ─── Status → color ────────────────────────────────────────
const STATUS_COLORS = {
  ACTIVE: '#22c55e',
  FALLOW: '#f59e0b',
  HARVESTED: '#3b82f6',
  PREPARING: '#8b5cf6',
};

function normalizeFieldPolygon(rawPolygon) {
  if (!rawPolygon) return null;

  let parsed = rawPolygon;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch (_) {
      return null;
    }
  }

  if (!Array.isArray(parsed)) return null;

  // GeoJSON Polygon coordinates: [[[lng,lat], ...]]
  if (
    Array.isArray(parsed[0])
    && Array.isArray(parsed[0][0])
    && typeof parsed[0][0][0] === 'number'
  ) {
    return parsed[0]
      .filter((pt) => Array.isArray(pt) && pt.length >= 2)
      .map((pt) => [Number(pt[1]), Number(pt[0])]);
  }

  // Direct [ [lat,lng], ... ]
  if (Array.isArray(parsed[0]) && typeof parsed[0][0] === 'number') {
    return parsed
      .filter((pt) => Array.isArray(pt) && pt.length >= 2)
      .map((pt) => [Number(pt[0]), Number(pt[1])]);
  }

  return null;
}

function pointInFieldPolygon(lat, lon, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][1];
    const yi = polygon[i][0];
    const xj = polygon[j][1];
    const yj = polygon[j][0];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / ((yj - yi) || 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function buildMaskedStatsFromPrediction(fullPrediction, polygon, fieldBounds) {
  if (!Array.isArray(fullPrediction) || !fullPrediction.length || !Array.isArray(fullPrediction[0])) {
    return null;
  }

  const h = fullPrediction.length;
  const w = fullPrediction[0]?.length || 0;
  if (!w) return null;

  const minLat = Number(fieldBounds?.min_lat ?? Math.min(...polygon.map((p) => p[0])));
  const maxLat = Number(fieldBounds?.max_lat ?? Math.max(...polygon.map((p) => p[0])));
  const minLon = Number(fieldBounds?.min_lon ?? Math.min(...polygon.map((p) => p[1])));
  const maxLon = Number(fieldBounds?.max_lon ?? Math.max(...polygon.map((p) => p[1])));

  const init = () => ({ min: Number.POSITIVE_INFINITY, max: Number.NEGATIVE_INFINITY, sum: 0, sumSq: 0, count: 0 });
  const ndviAgg = init();
  const ndwiAgg = init();
  const soilAgg = init();

  const updateAgg = (agg, value) => {
    const v = Number(value);
    if (!Number.isFinite(v)) return;
    agg.min = Math.min(agg.min, v);
    agg.max = Math.max(agg.max, v);
    agg.sum += v;
    agg.sumSq += v * v;
    agg.count += 1;
  };

  for (let y = 0; y < h; y++) {
    const lat = maxLat - ((y + 0.5) / h) * (maxLat - minLat || 1);
    for (let x = 0; x < w; x++) {
      const lon = minLon + ((x + 0.5) / w) * (maxLon - minLon || 1);
      if (!pointInFieldPolygon(lat, lon, polygon)) continue;

      const pixel = fullPrediction[y]?.[x];
      if (!Array.isArray(pixel) || pixel.length < 3) continue;

      updateAgg(ndviAgg, pixel[0]);
      updateAgg(ndwiAgg, pixel[1]);
      updateAgg(soilAgg, pixel[2]);
    }
  }

  const toStats = (agg) => {
    if (!agg.count) return null;
    const mean = agg.sum / agg.count;
    const variance = Math.max(0, agg.sumSq / agg.count - mean * mean);
    return {
      min: agg.min,
      max: agg.max,
      mean,
      std: Math.sqrt(variance),
    };
  };

  const ndvi_stats = toStats(ndviAgg);
  const ndwi_stats = toStats(ndwiAgg);
  const soil_stats = toStats(soilAgg);

  if (!ndvi_stats || !ndwi_stats || !soil_stats) {
    return null;
  }

  return { ndvi_stats, ndwi_stats, soil_stats };
}

function buildFieldAlignedPrediction(fullPrediction, polygon, fieldBounds, targetH = 256, targetW = 256) {
  if (!Array.isArray(fullPrediction) || !fullPrediction.length || !Array.isArray(fullPrediction[0])) {
    return null;
  }

  const srcH = fullPrediction.length;
  const srcW = fullPrediction[0]?.length || 0;
  if (!srcW || !polygon?.length) return null;

  const minLat = Number(fieldBounds?.min_lat ?? Math.min(...polygon.map((p) => p[0])));
  const maxLat = Number(fieldBounds?.max_lat ?? Math.max(...polygon.map((p) => p[0])));
  const minLon = Number(fieldBounds?.min_lon ?? Math.min(...polygon.map((p) => p[1])));
  const maxLon = Number(fieldBounds?.max_lon ?? Math.max(...polygon.map((p) => p[1])));

  const latDen = maxLat - minLat || 1;
  const lonDen = maxLon - minLon || 1;

  const aligned = Array.from({ length: targetH }, () => (
    Array.from({ length: targetW }, () => [Number.NaN, Number.NaN, Number.NaN])
  ));

  for (let y = 0; y < targetH; y++) {
    const lat = maxLat - ((y + 0.5) / targetH) * latDen;

    for (let x = 0; x < targetW; x++) {
      const lon = minLon + ((x + 0.5) / targetW) * lonDen;
      if (!pointInFieldPolygon(lat, lon, polygon)) continue;

      const srcY = Math.max(0, Math.min(srcH - 1, Math.floor(((maxLat - lat) / latDen) * srcH)));
      const srcX = Math.max(0, Math.min(srcW - 1, Math.floor(((lon - minLon) / lonDen) * srcW)));
      const pixel = fullPrediction[srcY]?.[srcX];

      if (Array.isArray(pixel) && pixel.length >= 3) {
        aligned[y][x] = [
          Number(pixel[0]),
          Number(pixel[1]),
          Number(pixel[2]),
        ];
      }
    }
  }

  return aligned;
}

function buildStatsFromPredictionArray(predictionArray) {
  if (!Array.isArray(predictionArray) || !predictionArray.length) return null;

  const init = () => ({ min: Number.POSITIVE_INFINITY, max: Number.NEGATIVE_INFINITY, sum: 0, sumSq: 0, count: 0 });
  const ndviAgg = init();
  const ndwiAgg = init();
  const soilAgg = init();

  const updateAgg = (agg, value) => {
    const v = Number(value);
    if (!Number.isFinite(v)) return;
    agg.min = Math.min(agg.min, v);
    agg.max = Math.max(agg.max, v);
    agg.sum += v;
    agg.sumSq += v * v;
    agg.count += 1;
  };

  for (let y = 0; y < predictionArray.length; y++) {
    for (let x = 0; x < (predictionArray[y]?.length || 0); x++) {
      const pixel = predictionArray[y]?.[x];
      if (!Array.isArray(pixel) || pixel.length < 3) continue;
      updateAgg(ndviAgg, pixel[0]);
      updateAgg(ndwiAgg, pixel[1]);
      updateAgg(soilAgg, pixel[2]);
    }
  }

  const toStats = (agg) => {
    if (!agg.count) return null;
    const mean = agg.sum / agg.count;
    const variance = Math.max(0, agg.sumSq / agg.count - mean * mean);
    return {
      min: agg.min,
      max: agg.max,
      mean,
      std: Math.sqrt(variance),
    };
  };

  const ndvi_stats = toStats(ndviAgg);
  const ndwi_stats = toStats(ndwiAgg);
  const soil_stats = toStats(soilAgg);

  if (!ndvi_stats || !ndwi_stats || !soil_stats) return null;
  return { ndvi_stats, ndwi_stats, soil_stats };
}

// ─── Tile layers ────────────────────────────────────────────
const TILE_LAYERS = {
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri',
    maxZoom: 19,
  },
  terrain: {
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenTopoMap',
    maxZoom: 17,
  },
  street: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap',
    maxZoom: 19,
  },
};

// ─── Auto-fit bounds component ──────────────────────────────
function FitBounds({ fields, selectedFieldId }) {
  const map = useMap();
  const hasFitted = useRef(false);
  const fitTimeoutRef = useRef(null);

  useEffect(() => {
    if (!map) {
      return;
    }

    let cancelled = false;

    const safeFitBounds = (positions, options) => {
      if (cancelled) return;

      const container = map.getContainer?.();
      if (!container || !map._loaded) return;

      try {
        map.stop();
        map.fitBounds(positions, { ...options, animate: false });
      } catch (error) {
        console.error('[FitBounds] Error fitting bounds:', error);
      }
    };

    try {
      if (selectedFieldId) {
        const f = fields.find((fi) => fi.id === selectedFieldId);
        const normalized = normalizeFieldPolygon(f?.polygon);
        if (normalized && normalized.length > 0) {
          const bounds = normalized.map((p) => [p[0], p[1]]);
          fitTimeoutRef.current = setTimeout(() => {
            safeFitBounds(bounds, { padding: [60, 60], maxZoom: 17 });
          }, 0);
        }
        return () => {
          cancelled = true;
          if (fitTimeoutRef.current) {
            clearTimeout(fitTimeoutRef.current);
            fitTimeoutRef.current = null;
          }
        };
      }

      if (!hasFitted.current && fields.length) {
        const allPts = fields.flatMap((f) => normalizeFieldPolygon(f.polygon) || []);
        if (allPts.length) {
          const positions = allPts.map((p) => [p[0], p[1]]);
          fitTimeoutRef.current = setTimeout(() => {
            safeFitBounds(positions, { padding: [40, 40], maxZoom: 16 });
            hasFitted.current = true;
          }, 0);
        }
      }
    } catch (error) {
      console.error('[FitBounds] Error fitting bounds:', error);
    }

    return () => {
      cancelled = true;
      if (fitTimeoutRef.current) {
        clearTimeout(fitTimeoutRef.current);
        fitTimeoutRef.current = null;
      }
    };
  }, [fields, selectedFieldId, map]);

  return null;
}

// ─── Main component ─────────────────────────────────────────
export default function FieldMap({
  fields,
  overlay = 'default',
  baseLayer = 'satellite',
  selectedFieldId,
  onSelectField,
  predictions = {},
  onPredictionsUpdate,
  onLoadingChange, // New callback for loading state
  t,
}) {
  // State for satellite data and predictions
  const [fetchingId, setFetchingId] = useState(null); // Currently fetching field ID
  const predictionCacheRef = useRef({}); // Cache to avoid repeated API calls
  const PREDICTION_CACHE_VERSION = 3;
  const CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

  // Notify parent of loading state changes
  useEffect(() => {
    onLoadingChange?.(fetchingId);
  }, [fetchingId, onLoadingChange]);

  // Fetch satellite data and generate predictions when field is selected
  useEffect(() => {
    if (!selectedFieldId) {
      setFetchingId(null);
      return;
    }

    const selectedField = fields.find((f) => f.id === selectedFieldId);
    if (!selectedField) {
      setFetchingId(null);
      return;
    }

    // Use cache only if not expired (2-hour TTL)
    const cachedPrediction = predictionCacheRef.current[selectedFieldId];
    if (cachedPrediction) {
      const fetchedAtMs = new Date(cachedPrediction.fetchedAt || 0).getTime();
      const isCacheFresh = Number.isFinite(fetchedAtMs) && Date.now() - fetchedAtMs < CACHE_TTL_MS;
      const hasExpectedVersion = Number(cachedPrediction.cacheVersion) === PREDICTION_CACHE_VERSION;

      if (isCacheFresh && hasExpectedVersion) {
        onPredictionsUpdate?.((prev) => ({
          ...prev,
          [selectedFieldId]: cachedPrediction,
        }));
        setFetchingId(null);
        return;
      }

      // Remove stale cache entry to force refetch
      delete predictionCacheRef.current[selectedFieldId];
    }

    // Fetch satellite data and predict (tile-based)
    const fetchAndPredict = async () => {
      setFetchingId(selectedFieldId);
      try {
        const polygon = normalizeFieldPolygon(selectedField.polygon) || [[35.5, 10.5]];
        
        // Calculate field bounds
        const lats = polygon.map(p => p[0]);
        const lons = polygon.map(p => p[1]);
        const minLat = Math.min(...lats);
        const maxLat = Math.max(...lats);
        const minLon = Math.min(...lons);
        const maxLon = Math.max(...lons);
        
        // Estimate field size in degrees and create tile grid
        const latSpan = maxLat - minLat;
        const lonSpan = maxLon - minLon;
        
        // Adaptive tile sizing to limit request count
        const baseTileLat = 0.02; // ~2.2km at equator
        const midLat = (minLat + maxLat) / 2;
        const safeCos = Math.max(0.2, Math.cos((midLat * Math.PI) / 180));
        const baseTileLon = baseTileLat / safeCos;

        let tileLat = baseTileLat;
        let tileLon = baseTileLon;
        let tilesLat = Math.max(1, Math.ceil(latSpan / tileLat));
        let tilesLon = Math.max(1, Math.ceil(lonSpan / tileLon));

        const maxTiles = 12;
        const totalTiles = tilesLat * tilesLon;
        if (totalTiles > maxTiles) {
          const scale = Math.sqrt(totalTiles / maxTiles);
          tileLat = baseTileLat * scale;
          tileLon = baseTileLon * scale;
          tilesLat = Math.max(1, Math.ceil(latSpan / tileLat));
          tilesLon = Math.max(1, Math.ceil(lonSpan / tileLon));
        }
        
        console.log(`[Tiling] Field bounds: lat[${minLat}, ${maxLat}], lon[${minLon}, ${maxLon}]`);
        console.log(`[Tiling] Creating ${tilesLat}x${tilesLon} tile grid`);
        
        const tileJobs = [];
        for (let row = 0; row < tilesLat; row++) {
          for (let col = 0; col < tilesLon; col++) {
            const tileLat_start = minLat + row * tileLat;
            const tileLat_end = Math.min(maxLat, tileLat_start + tileLat);
            const tileLon_start = minLon + col * tileLon;
            const tileLon_end = Math.min(maxLon, tileLon_start + tileLon);
            const centerLat = (tileLat_start + tileLat_end) / 2;
            const centerLon = (tileLon_start + tileLon_end) / 2;

            tileJobs.push({
              row,
              col,
              centerLat,
              centerLon,
              bounds: {
                minLat: tileLat_start,
                maxLat: tileLat_end,
                minLon: tileLon_start,
                maxLon: tileLon_end,
              },
            });
          }
        }

        const tiles = [];
        const concurrency = 4;
        for (let index = 0; index < tileJobs.length; index += concurrency) {
          const chunk = tileJobs.slice(index, index + concurrency);
          const results = await Promise.all(
            chunk.map(async (job) => {
              const { data: satelliteData, source } = await fetchSatelliteData(
                job.centerLat,
                job.centerLon,
                selectedField,
              );

              if (!satelliteData) return null;
              return {
                patch: satelliteData,
                row: job.row,
                col: job.col,
                bounds: job.bounds,
                source,
              };
            }),
          );

          tiles.push(...results.filter(Boolean));
        }
        
        if (tiles.length === 0) {
          throw new Error('No satellite data fetched for any tile');
        }
        
        console.log(`[Tiling] Fetched ${tiles.length} tiles, calling tiled prediction...`);
        
        // Get tiled prediction from U-Net model
        const prediction = await predictFromTiles(tiles, polygon, true);
        
        console.log('[Tiled Prediction Response]', {
          model_name: prediction.model_name,
          tile_count: prediction.tile_count,
          field_bounds: prediction.field_bounds,
          ndvi_stats: prediction.ndvi_stats,
          ndwi_stats: prediction.ndwi_stats,
          soil_stats: prediction.soil_stats,
          prediction_shape: prediction.full_prediction ? `[${prediction.full_prediction.length}][${prediction.full_prediction[0]?.length}][${prediction.full_prediction[0]?.[0]?.length}]` : 'null',
          sample_values: prediction.full_prediction ? prediction.full_prediction[Math.floor(prediction.full_prediction.length/2)][Math.floor(prediction.full_prediction[0].length/2)] : 'N/A',
        });
        
        if (prediction && prediction.model_name) {
          const fullPrediction = prediction.full_prediction || null;
          const alignedPrediction = fullPrediction
            ? buildFieldAlignedPrediction(fullPrediction, polygon, prediction.field_bounds, 256, 256)
            : null;
          const maskedStats = alignedPrediction
            ? buildStatsFromPredictionArray(alignedPrediction)
            : (fullPrediction ? buildMaskedStatsFromPrediction(fullPrediction, polygon, prediction.field_bounds) : null);

          // Cache the result
          const satelliteSource = tiles[0]?.source || 'unknown';
          predictionCacheRef.current[selectedFieldId] = {
            ...prediction,
            ...(maskedStats || {}),
            prediction: alignedPrediction || fullPrediction,
            raw_prediction: fullPrediction,
            satelliteSource,
            fetchedAt: new Date().toISOString(),
            cacheVersion: PREDICTION_CACHE_VERSION,
            tile_count: tiles.length,
          };

          // Update state with prediction
          onPredictionsUpdate?.((prev) => ({
            ...prev,
            [selectedFieldId]: predictionCacheRef.current[selectedFieldId],
          }));
        }
      } catch (error) {
        console.error('Satellite fetch or tiled prediction error:', error);
        console.log('[Fallback] Trying single-patch prediction instead...');
        // Fallback to single-patch prediction
        try {
          const normalizedPolygon = normalizeFieldPolygon(selectedField.polygon);
          const [lat, lon] = normalizedPolygon?.[0] || [35.5, 10.5];
          const { data: satelliteData, source } = await fetchSatelliteData(lat, lon, selectedField);
          const prediction = await predictFromPatch(satelliteData, true);
          
          console.log('[Single-Patch Prediction Response]', {
            model_name: prediction.model_name,
            input_shape: prediction.input_shape,
            output_shape: prediction.output_shape,
            ndvi_stats: prediction.ndvi_stats,
            ndwi_stats: prediction.ndwi_stats,
            soil_stats: prediction.soil_stats,
          });
          
          if (prediction && prediction.model_name) {
            predictionCacheRef.current[selectedFieldId] = {
              ...prediction,
              satelliteSource: source,
              fetchedAt: new Date().toISOString(),
              cacheVersion: PREDICTION_CACHE_VERSION,
              tile_count: 1,
            };
            
            onPredictionsUpdate?.((prev) => ({
              ...prev,
              [selectedFieldId]: predictionCacheRef.current[selectedFieldId],
            }));
          }
        } catch (fallbackError) {
          console.error('Fallback single-patch prediction also failed:', fallbackError);
        }
      } finally {
        setFetchingId(null);
      }
    };

    fetchAndPredict();
  }, [selectedFieldId]); // Only depend on selectedFieldId, not fields array

  // Compute color based on overlay type, using predictions if available
  const getColor = useCallback(
    (field) => {
      // Use predicted values if available and overlay is ndvi/ndwi
      const prediction = predictions[field.id];
      
      if (overlay === 'ndvi') {
        // Use predicted NDVI mean if available, else field NDVI
        const ndvi = prediction?.ndvi_stats?.mean ?? field.ndvi;
        return ndviColor(ndvi);
      } else if (overlay === 'ndwi') {
        // Use predicted NDWI mean if available, else field NDWI
        const ndwi = prediction?.ndwi_stats?.mean ?? field.ndwi;
        return ndwiColor(ndwi);
      } else if (overlay === 'status') {
        return STATUS_COLORS[field.status] || '#9ca3af';
      } else {
        return field.color || '#22c55e';
      }
    },
    [overlay, predictions],
  );

  const tile = TILE_LAYERS[baseLayer] || TILE_LAYERS.satellite;

  return (
    <div className="relative w-full h-full rounded-xl overflow-hidden border border-gray-200 shadow-sm">
      <MapContainer
        center={[34.5, 9.5]}
        zoom={7}
        zoomControl={false}
        className="w-full h-full"
        style={{ background: '#1a1a2e' }}
      >
        <ZoomControl position="bottomright" />
        <TileLayer url={tile.url} attribution={tile.attribution} maxZoom={tile.maxZoom} />
        <FitBounds fields={fields} selectedFieldId={selectedFieldId} />

        {fields.map((field) => {
          const normalizedPolygon = normalizeFieldPolygon(field.polygon);
          if (!normalizedPolygon || !normalizedPolygon.length) return null;
          const positions = normalizedPolygon.map((p) => [p[0], p[1]]);
          const color = getColor(field);
          const isSelected = field.id === selectedFieldId;

          return (
            <Polygon
              key={`${field.id}-${overlay}-${predictions[field.id] ? 'pred' : 'def'}`}
              positions={positions}
              pathOptions={{
                color: isSelected ? '#ffffff' : color,
                fillColor: color,
                fillOpacity: isSelected ? 0.7 : 0.5,
                weight: isSelected ? 3 : 2,
                dashArray: isSelected ? '' : '4 4',
              }}
              eventHandlers={{
                click: () => onSelectField?.(field.id),
                mouseover: (e) => {
                  e.target.setStyle({ fillOpacity: 0.75, weight: 3 });
                },
                mouseout: (e) => {
                  if (field.id !== selectedFieldId) {
                    e.target.setStyle({ fillOpacity: 0.5, weight: 2 });
                  }
                },
              }}
            >
              <Tooltip direction="top" sticky>
                <div className="text-xs space-y-1">
                  <p className="font-bold">{field.name}</p>
                  <p className="text-gray-600">
                    {field.cropType || '—'} · {field.area} ha
                  </p>
                  
                  {/* Show loading state */}
                  {fetchingId === field.id && (
                    <p className="text-blue-600 flex items-center gap-1">
                      <span className="inline-block w-2 h-2 bg-blue-600 rounded-full animate-pulse" />
                      Fetching satellite data...
                    </p>
                  )}
                  
                  {/* Show prediction values if available */}
                  {predictions[field.id] && (
                    <>
                      {overlay === 'ndvi' && (
                        <p className="text-green-700 font-medium">
                          🔍 NDVI: {(predictions[field.id]?.ndvi_stats?.mean ?? field.ndvi ?? 0).toFixed(3)}
                        </p>
                      )}
                      {overlay === 'ndwi' && (
                        <p className="text-blue-700 font-medium">
                          💧 NDWI: {(predictions[field.id]?.ndwi_stats?.mean ?? field.ndwi ?? 0).toFixed(3)}
                        </p>
                      )}
                      <p className="text-xs text-gray-500">
                        📡 {predictions[field.id].satelliteSource}
                      </p>
                    </>
                  )}
                  
                  {/* Show field values as fallback */}
                  {!predictions[field.id] && !fetchingId && (
                    <>
                      {overlay === 'ndvi' && <p>NDVI: {field.ndvi?.toFixed(2) ?? '—'}</p>}
                      {overlay === 'ndwi' && <p>NDWI: {field.ndwi?.toFixed(2) ?? '—'}</p>}
                    </>
                  )}
                </div>
              </Tooltip>
            </Polygon>
          );
        })}
      </MapContainer>

      {/* Gradient Legend */}
      {(overlay === 'ndvi' || overlay === 'ndwi') && (
        <div className="absolute bottom-16 left-3 bg-white/90 backdrop-blur-md rounded-lg px-3 py-2 shadow-lg border border-gray-200 z-[1000]">
          <p className="text-[10px] font-semibold text-gray-700 mb-1">
            {overlay === 'ndvi' ? 'NDVI' : 'NDWI'}
          </p>
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] text-gray-500">0</span>
            <div
              className="w-24 h-2.5 rounded-full"
              style={{
                background:
                  overlay === 'ndvi'
                    ? 'linear-gradient(to right, #ef4444, #facc15, #22c55e)'
                    : 'linear-gradient(to right, #d9ac77, #06b6d4, #2563eb)',
              }}
            />
            <span className="text-[9px] text-gray-500">1</span>
          </div>
          <div className="flex justify-between text-[8px] text-gray-400 mt-0.5 px-3">
            <span>{overlay === 'ndvi' ? t.crops.lowHealth : t.crops.lowWater}</span>
            <span>{overlay === 'ndvi' ? t.crops.highHealth : t.crops.highWater}</span>
          </div>
        </div>
      )}

      {overlay === 'status' && (
        <div className="absolute bottom-16 left-3 bg-white/90 backdrop-blur-md rounded-lg px-3 py-2.5 shadow-lg border border-gray-200 z-[1000]">
          <p className="text-[10px] font-semibold text-gray-700 mb-1.5">{t.crops.legend}</p>
          <div className="space-y-1">
            {[
              { key: 'ACTIVE', label: t.crops.activeField },
              { key: 'FALLOW', label: t.crops.fallowField },
              { key: 'HARVESTED', label: t.crops.harvestedField },
              { key: 'PREPARING', label: t.crops.preparingField },
            ].map((s) => (
              <div key={s.key} className="flex items-center gap-1.5">
                <div
                  className="w-3 h-3 rounded-sm"
                  style={{ backgroundColor: STATUS_COLORS[s.key] }}
                />
                <span className="text-[9px] text-gray-600">{s.label}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
