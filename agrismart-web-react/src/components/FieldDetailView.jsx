import { useRef, useEffect, useCallback, useMemo, useState } from 'react';
import {
  X, Maximize2, Layers, Sprout, Mountain,
  Droplets, Sun, Wind, ThermometerSun, Shovel,
  Eye, Bug, AlertTriangle, Shield, Zap,
} from 'lucide-react';

/* ═══════════════════════════════════════════════════════════════
   UTILITY FUNCTIONS
   ═══════════════════════════════════════════════════════════════ */
function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}
function lerpColor(a, b, t) {
  const parse = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  const [r1, g1, b1] = parse(a);
  const [r2, g2, b2] = parse(b);
  const ch = (v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
  return `#${ch(r1 + (r2 - r1) * t)}${ch(g1 + (g2 - g1) * t)}${ch(b1 + (b2 - b1) * t)}`;
}

/* multi-stop gradients */
function ndviGradient(v) {
  const stops = [
    { t: 0, c: '#d73027' }, { t: 0.25, c: '#fc8d59' }, { t: 0.4, c: '#fee08b' },
    { t: 0.55, c: '#d9ef8b' }, { t: 0.7, c: '#66bd63' }, { t: 1, c: '#1a9850' },
  ];
  return multiStopGrad(v, stops);
}
function ndwiGradient(v) {
  const stops = [
    { t: 0, c: '#d9ac77' }, { t: 0.3, c: '#90cfd4' }, { t: 0.5, c: '#48b4c8' },
    { t: 0.7, c: '#2882b8' }, { t: 1, c: '#1a5276' },
  ];
  return multiStopGrad(v, stops);
}
function soilQualityGradient(v) {
  const stops = [
    { t: 0, c: '#8B4513' }, { t: 0.3, c: '#CD853F' }, { t: 0.5, c: '#D2B48C' },
    { t: 0.7, c: '#DAA520' }, { t: 1, c: '#228B22' },
  ];
  return multiStopGrad(v, stops);
}
function diseaseGradient(v) {
  const stops = [
    { t: 0, c: '#22c55e' }, { t: 0.3, c: '#86efac' }, { t: 0.5, c: '#fde68a' },
    { t: 0.7, c: '#fb923c' }, { t: 0.85, c: '#ef4444' }, { t: 1, c: '#991b1b' },
  ];
  return multiStopGrad(v, stops);
}
function multiStopGrad(v, stops) {
  const cl = Math.max(0, Math.min(1, v));
  for (let i = 0; i < stops.length - 1; i++) {
    if (cl <= stops[i + 1].t) {
      const lt = (cl - stops[i].t) / (stops[i + 1].t - stops[i].t);
      return lerpColor(stops[i].c, stops[i + 1].c, lt);
    }
  }
  return stops[stops.length - 1].c;
}

function pointInPolygon(px, py, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0], yi = polygon[i][1];
    const xj = polygon[j][0], yj = polygon[j][1];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function createUniformGrid(baseValue, resolution) {
  const value = Math.max(0, Math.min(1, baseValue));
  return Array.from({ length: resolution }, () => Array.from({ length: resolution }, () => value));
}

function normalizePolygon(polygon, w, h, padding = 20) {
  if (!polygon?.length) return [];
  const lats = polygon.map((p) => p[0]), lngs = polygon.map((p) => p[1]);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const rangeLat = maxLat - minLat || 1, rangeLng = maxLng - minLng || 1;
  const drawW = w - padding * 2, drawH = h - padding * 2;
  const scale = Math.min(drawW / rangeLng, drawH / rangeLat);
  const ofsX = padding + (drawW - rangeLng * scale) / 2;
  const ofsY = padding + (drawH - rangeLat * scale) / 2;
  return polygon.map((p) => [ofsX + (p[1] - minLng) * scale, ofsY + (maxLat - p[0]) * scale]);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function drawPill(ctx, text, x, y, bg, fg, font = '700 10px Inter, system-ui, sans-serif') {
  ctx.font = font;
  const tw = ctx.measureText(text).width;
  const px = x - tw / 2 - 8, py = y - 10, pw = tw + 16, ph = 20, pr = 6;
  ctx.fillStyle = bg;
  roundRect(ctx, px, py, pw, ph, pr);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.fillText(text, x - tw / 2, y + 3);
}

/* ─── Static data ───────────────────────────────────────── */
const CROP_CONFIG = {
  Olive:       { color: '#4ade80', trunk: '#8B6914', canopy: '#3B7A23', icon: '🫒', rows: 5, spacing: 'orchard' },
  Wheat:       { color: '#facc15', trunk: '#DAA520', canopy: '#F4D03F', icon: '🌾', rows: 12, spacing: 'dense' },
  'Date Palm': { color: '#f97316', trunk: '#8B4513', canopy: '#228B22', icon: '🌴', rows: 4, spacing: 'orchard' },
  Tomato:      { color: '#ef4444', trunk: '#556B2F', canopy: '#DC143C', icon: '🍅', rows: 8, spacing: 'row' },
  Potato:      { color: '#a78bfa', trunk: '#8B6914', canopy: '#6B8E23', icon: '🥔', rows: 10, spacing: 'row' },
  Citrus:      { color: '#06b6d4', trunk: '#8B6914', canopy: '#228B22', icon: '🍊', rows: 5, spacing: 'orchard' },
};

const SOIL_PROFILES = {
  'Argilo-calcaire': { ph: 7.8, organic: 2.1, nitrogen: 35, phosphorus: 18, potassium: 210, texture: [40, 35, 25], drainage: 'moderate', cec: 24 },
  'Limoneux':        { ph: 6.5, organic: 3.2, nitrogen: 52, phosphorus: 28, potassium: 180, texture: [20, 55, 25], drainage: 'good', cec: 18 },
  'Sableux':         { ph: 6.8, organic: 1.4, nitrogen: 22, phosphorus: 12, potassium: 95,  texture: [10, 15, 75], drainage: 'excellent', cec: 8 },
  'Argilo-limoneux': { ph: 7.2, organic: 2.8, nitrogen: 48, phosphorus: 24, potassium: 195, texture: [35, 45, 20], drainage: 'moderate', cec: 22 },
  'Argilo-sableux':  { ph: 7.0, organic: 2.0, nitrogen: 30, phosphorus: 15, potassium: 150, texture: [30, 20, 50], drainage: 'good', cec: 15 },
};

/* dynamic soil profile layers per type */
const SOIL_LAYER_PROFILES = {
  'Argilo-calcaire': [
    { key: 'topsoil', depth: '0-15 cm', color: '#5C3D2E', height: 0.15, texture: 'organic', label: 'Topsoil (O/A)' },
    { key: 'clayCalc', depth: '15-45 cm', color: '#9B7653', height: 0.22, texture: 'clay-calc', label: 'Clay-calcareous (Bt)' },
    { key: 'calcAccum', depth: '45-80 cm', color: '#D4C5A9', height: 0.28, texture: 'calc-nodules', label: 'Calcic accumulation (Bk)' },
    { key: 'limestone', depth: '80-120 cm', color: '#E8DCC8', height: 0.20, texture: 'limestone', label: 'Weathered limestone (C)' },
    { key: 'bedrock', depth: '120+ cm', color: '#B8B0A0', height: 0.15, texture: 'rock', label: 'Limestone bedrock (R)' },
  ],
  'Limoneux': [
    { key: 'topsoil', depth: '0-25 cm', color: '#3E2F22', height: 0.20, texture: 'organic', label: 'Humus-rich topsoil (Ap)' },
    { key: 'siltLayer', depth: '25-55 cm', color: '#8B7355', height: 0.25, texture: 'silt', label: 'Silt loam (Bw)' },
    { key: 'compacted', depth: '55-90 cm', color: '#A69279', height: 0.25, texture: 'mixed', label: 'Compacted silt (Bt)' },
    { key: 'parent', depth: '90-130 cm', color: '#C4B296', height: 0.18, texture: 'alluvial', label: 'Alluvial deposit (C)' },
    { key: 'gravel', depth: '130+ cm', color: '#9CA3AF', height: 0.12, texture: 'gravel', label: 'Gravel bed (2C)' },
  ],
  'Sableux': [
    { key: 'topsoil', depth: '0-10 cm', color: '#6B5B4F', height: 0.12, texture: 'organic', label: 'Thin topsoil (A)' },
    { key: 'sandA', depth: '10-40 cm', color: '#C4A882', height: 0.22, texture: 'sand', label: 'Fine sand (E)' },
    { key: 'sandB', depth: '40-80 cm', color: '#D9C9A8', height: 0.28, texture: 'coarse-sand', label: 'Coarse sand (Bs)' },
    { key: 'sandstone', depth: '80-120 cm', color: '#E8D9B8', height: 0.23, texture: 'sandstone', label: 'Cemented sand (C)' },
    { key: 'bedrock', depth: '120+ cm', color: '#C8B898', height: 0.15, texture: 'rock', label: 'Sandstone bedrock (R)' },
  ],
  'Argilo-limoneux': [
    { key: 'topsoil', depth: '0-20 cm', color: '#4A3728', height: 0.18, texture: 'organic', label: 'Topsoil (Ap)' },
    { key: 'claySilt', depth: '20-50 cm', color: '#7A6548', height: 0.24, texture: 'clay-silt', label: 'Clay-silt (Bt)' },
    { key: 'gleyed', depth: '50-85 cm', color: '#8B9178', height: 0.24, texture: 'gleyed', label: 'Gleyed horizon (Btg)' },
    { key: 'parent', depth: '85-120 cm', color: '#B5A88A', height: 0.20, texture: 'mixed', label: 'Parent material (C)' },
    { key: 'bedrock', depth: '120+ cm', color: '#9CA3AF', height: 0.14, texture: 'rock', label: 'Bedrock (R)' },
  ],
  'Argilo-sableux': [
    { key: 'topsoil', depth: '0-18 cm', color: '#5C4A3A', height: 0.16, texture: 'organic', label: 'Sandy topsoil (Ap)' },
    { key: 'claySand', depth: '18-45 cm', color: '#8B7355', height: 0.22, texture: 'clay-sand', label: 'Clay-sand mix (Bt)' },
    { key: 'ironPan', depth: '45-65 cm', color: '#A0522D', height: 0.16, texture: 'iron-pan', label: 'Iron-rich pan (Bir)' },
    { key: 'sandSub', depth: '65-100 cm', color: '#C4A86B', height: 0.24, texture: 'sand', label: 'Sandy substratum (C)' },
    { key: 'bedrock', depth: '100+ cm', color: '#A8998A', height: 0.22, texture: 'rock', label: 'Weathered rock (Cr)' },
  ],
};

/* Pest/anomaly data generator per crop type */
const ANOMALY_TYPES = {
  Olive:       [
    { type: 'pest', name: 'Olive Fruit Fly', icon: '🪰', risk: 0.65 },
    { type: 'disease', name: 'Peacock Spot', icon: '🦠', risk: 0.55 },
    { type: 'pest', name: 'Black Scale', icon: '🐛', risk: 0.3 },
    { type: 'anomaly', name: 'Nutrient chlorosis', icon: '⚠️', risk: 0.4 },
  ],
  Wheat:       [
    { type: 'disease', name: 'Brown Rust', icon: '🦠', risk: 0.7 },
    { type: 'pest', name: 'Hessian Fly', icon: '🪰', risk: 0.45 },
    { type: 'pest', name: 'Aphids', icon: '🐛', risk: 0.55 },
    { type: 'anomaly', name: 'Lodging risk', icon: '⚠️', risk: 0.35 },
  ],
  'Date Palm': [
    { type: 'pest', name: 'Red Palm Weevil', icon: '🪲', risk: 0.8 },
    { type: 'disease', name: 'Bayoud Disease', icon: '🦠', risk: 0.6 },
    { type: 'pest', name: 'Parlatoria Scale', icon: '🐛', risk: 0.4 },
    { type: 'anomaly', name: 'Heat stress signs', icon: '🌡️', risk: 0.5 },
  ],
  Tomato:      [
    { type: 'disease', name: 'Late Blight', icon: '🦠', risk: 0.85 },
    { type: 'pest', name: 'Tomato Hornworm', icon: '🐛', risk: 0.6 },
    { type: 'pest', name: 'Whitefly', icon: '🪰', risk: 0.5 },
    { type: 'anomaly', name: 'Blossom End Rot', icon: '⚠️', risk: 0.45 },
  ],
  Potato:      [
    { type: 'disease', name: 'Early Blight', icon: '🦠', risk: 0.75 },
    { type: 'pest', name: 'Colorado Beetle', icon: '🪲', risk: 0.7 },
    { type: 'pest', name: 'Wireworms', icon: '🐛', risk: 0.4 },
    { type: 'anomaly', name: 'Scab patches', icon: '⚠️', risk: 0.3 },
  ],
  Citrus:      [
    { type: 'pest', name: 'Citrus Leafminer', icon: '🐛', risk: 0.6 },
    { type: 'disease', name: 'Citrus Canker', icon: '🦠', risk: 0.55 },
    { type: 'pest', name: 'Mealybugs', icon: '🪲', risk: 0.4 },
    { type: 'anomaly', name: 'Iron deficiency', icon: '⚠️', risk: 0.35 },
  ],
};


/* ═══════════════════════════════════════════════════════════════
   LARGE INTERACTIVE HEATMAP CANVAS
   — bigger, smoother, with disease/anomaly overlay markers
   ═══════════════════════════════════════════════════════════════ */
function LargeHeatmapCanvas({ field, mode, t, predictions, isLoading, onCellHover, showAnomalies }) {
  const canvasRef = useRef(null);
  const RES = 96; // higher res for smoother rendering
  const baseValue = predictions
    ? (mode === 'ndvi' ? predictions.ndvi_stats?.mean ?? 0.5
        : mode === 'ndwi' ? predictions.ndwi_stats?.mean ?? 0.5
        : mode === 'disease' ? 0.15
        : predictions.soil_stats?.mean ?? 0.6)
    : (mode === 'ndvi' ? (field.ndvi ?? 0.5)
        : mode === 'ndwi' ? (field.ndwi ?? 0.5)
        : mode === 'disease' ? 0.15
        : 0.6);
  const colorFn = mode === 'ndvi' ? ndviGradient
    : mode === 'ndwi' ? ndwiGradient
    : mode === 'disease' ? diseaseGradient
    : soilQualityGradient;
  const grid = useMemo(() => {
    // If predictions available, use actual prediction data
    if (predictions?.prediction) {
      const predArray = predictions.prediction;
      const channelIndex = mode === 'ndvi' ? 0 : mode === 'ndwi' ? 1 : 2; // soil quality
      const grid = [];
      
      // Determine actual dimensions of prediction array
      // For tiled predictions: [height][width][3]
      // For single patch: [1][256][256][3] or [256][256][3]
      let actualH, actualW;
      if (Array.isArray(predArray[0]?.[0]?.[0])) {
        // Has batch dimension [batch][h][w][c]
        actualH = predArray[0].length;
        actualW = predArray[0][0].length;
      } else {
        // Direct [h][w][c]
        actualH = predArray.length;
        actualW = predArray[0]?.length || 256;
      }
      
      const stepH = actualH / RES;
      const stepW = actualW / RES;
      
      for (let gy = 0; gy < RES; gy++) {
        grid[gy] = [];
        for (let gx = 0; gx < RES; gx++) {
          const srcY = Math.floor(gy * stepH);
          const srcX = Math.floor(gx * stepW);
          
          // Access with or without batch dimension
          let value;
          if (Array.isArray(predArray[0]?.[0]?.[0])) {
            // Has batch dimension
            value = predArray[0]?.[srcY]?.[srcX]?.[channelIndex];
          } else {
            // Direct access
            value = predArray[srcY]?.[srcX]?.[channelIndex];
          }
          
          // Ensure value is a valid number in 0-1 range
          if (typeof value !== 'number' || isNaN(value)) {
            value = baseValue;
          } else {
            // Normalize to 0-1 if outside range (in case model output needs normalization)
            value = Math.max(0, Math.min(1, value));
          }
          
          grid[gy][gx] = value;
        }
      }
      return grid;
    }
    // Fallback: use current dynamic field metric as a uniform map
    return createUniformGrid(baseValue, RES);
  }, [baseValue, predictions, mode]);

  const polyRef = useRef([]);
  const bboxRef = useRef({ bx0: 0, by0: 0, bw: 0, bh: 0 });

  // Generate anomaly markers (stable per field)
  const anomalyMarkers = useMemo(() => {
    const rng = mulberry32(hashStr(field.id + 'anom'));
    const cropAnomalies = ANOMALY_TYPES[field.cropType] || ANOMALY_TYPES.Wheat;
    const diseases = field.diseaseDetections || [];
    const markers = [];
    // From actual disease detections
    diseases.forEach((d, i) => {
      markers.push({
        nx: 0.15 + rng() * 0.7, ny: 0.15 + rng() * 0.7,
        type: 'disease', name: d.diseaseName, severity: d.severity,
        confidence: d.confidence, treatment: d.treatment, description: d.description,
        icon: '🦠', radius: d.severity === 'HIGH' || d.severity === 'CRITICAL' ? 18 : 12,
        fromDetection: true,
      });
    });
    // Simulated pest/anomaly spots
    cropAnomalies.forEach((a) => {
      if (rng() < a.risk * 0.7) {
        markers.push({
          nx: 0.1 + rng() * 0.8, ny: 0.1 + rng() * 0.8,
          type: a.type, name: a.name, icon: a.icon,
          severity: a.risk > 0.6 ? 'HIGH' : a.risk > 0.4 ? 'MEDIUM' : 'LOW',
          confidence: Math.round(60 + rng() * 35),
          radius: 8 + a.risk * 14,
          fromDetection: false,
        });
      }
    });
    return markers;
  }, [field.id, field.cropType, field.diseaseDetections]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !field.polygon?.length) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = rect.width, h = rect.height;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const poly = normalizePolygon(field.polygon, w, h, 36);
    polyRef.current = poly;
    if (!poly.length) return;

    const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
    const bx0 = Math.floor(Math.min(...xs)), by0 = Math.floor(Math.min(...ys));
    const bx1 = Math.ceil(Math.max(...xs)), by1 = Math.ceil(Math.max(...ys));
    const bw = bx1 - bx0, bh = by1 - by0;
    bboxRef.current = { bx0, by0, bw, bh };
    const cellW = bw / RES, cellH = bh / RES;

    // ─── Draw heatmap cells ───
    for (let gy = 0; gy < RES; gy++) {
      for (let gx = 0; gx < RES; gx++) {
        const cx = bx0 + (gx + 0.5) * cellW, cy = by0 + (gy + 0.5) * cellH;
        if (!pointInPolygon(cx, cy, poly)) continue;
        ctx.fillStyle = colorFn(grid[gy][gx]);
        ctx.fillRect(bx0 + gx * cellW, by0 + gy * cellH, cellW + 0.5, cellH + 0.5);
      }
    }

    // ─── Clip to polygon ───
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.beginPath();
    poly.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // ─── Shadow + border ───
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    poly.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    poly.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
    ctx.closePath();
    ctx.stroke();

    // ─── Zone labels (advanced: value-based with % coverage) ───
    const zones = computeZones(grid, poly, bx0, by0, cellW, cellH, RES, mode);
    ctx.font = '700 10px Inter, system-ui, sans-serif';
    zones.forEach((z) => {
      const bg = z.level === 'high' ? 'rgba(22,163,74,0.92)' : z.level === 'mid' ? 'rgba(234,179,8,0.92)' : 'rgba(220,38,38,0.92)';
      drawPill(ctx, z.label, z.x, z.y, bg, '#fff');
    });

    // ─── Min / Max badges ───
    let minV = 1, maxV = 0;
    for (let gy = 0; gy < RES; gy++) {
      for (let gx = 0; gx < RES; gx++) {
        const cx = bx0 + (gx + 0.5) * cellW, cy = by0 + (gy + 0.5) * cellH;
        if (!pointInPolygon(cx, cy, poly)) continue;
        if (grid[gy][gx] < minV) minV = grid[gy][gx];
        if (grid[gy][gx] > maxV) maxV = grid[gy][gx];
      }
    }
    drawPill(ctx, `▼ ${minV.toFixed(2)}`, bx0 + 40, by1 - 12, 'rgba(255,255,255,0.94)', '#64748b', '600 9px Inter, system-ui, sans-serif');
    drawPill(ctx, `▲ ${maxV.toFixed(2)}`, bx1 - 40, by0 + 16, 'rgba(255,255,255,0.94)', '#334155', '600 9px Inter, system-ui, sans-serif');

    // ─── Anomaly / disease / pest markers ───
    if (showAnomalies && anomalyMarkers.length > 0) {
      anomalyMarkers.forEach((m) => {
        const mx = bx0 + m.nx * bw;
        const my = by0 + m.ny * bh;
        if (!pointInPolygon(mx, my, poly)) return;

        // Pulsing risk ring
        const ringColor = m.severity === 'HIGH' || m.severity === 'CRITICAL'
          ? 'rgba(239,68,68,0.35)' : m.severity === 'MEDIUM'
          ? 'rgba(251,146,60,0.3)' : 'rgba(234,179,8,0.25)';
        ctx.fillStyle = ringColor;
        ctx.beginPath();
        ctx.arc(mx, my, m.radius + 4, 0, Math.PI * 2);
        ctx.fill();

        // Inner affected zone
        const coreColor = m.severity === 'HIGH' || m.severity === 'CRITICAL'
          ? 'rgba(239,68,68,0.5)' : m.severity === 'MEDIUM'
          ? 'rgba(251,146,60,0.4)' : 'rgba(234,179,8,0.35)';
        ctx.fillStyle = coreColor;
        ctx.beginPath();
        ctx.arc(mx, my, m.radius, 0, Math.PI * 2);
        ctx.fill();

        // Dashed border ring
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = m.severity === 'HIGH' || m.severity === 'CRITICAL' ? '#dc2626' : '#f59e0b';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(mx, my, m.radius + 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Icon
        ctx.font = `${m.radius > 14 ? 14 : 11}px serif`;
        ctx.fillText(m.icon, mx - (m.radius > 14 ? 7 : 5), my + (m.radius > 14 ? 5 : 4));

        // Tiny label
        ctx.font = '600 8px Inter, system-ui, sans-serif';
        const labelW = ctx.measureText(m.name).width;
        ctx.fillStyle = 'rgba(0,0,0,0.7)';
        roundRect(ctx, mx - labelW / 2 - 4, my + m.radius + 2, labelW + 8, 13, 3);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.fillText(m.name, mx - labelW / 2, my + m.radius + 12);
      });
    }

  }, [field, mode, grid, colorFn, showAnomalies, anomalyMarkers]);

  // ─── Mouse hover ───
  const handleMouseMove = useCallback((e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    const { bx0, by0, bw, bh } = bboxRef.current;
    const cellW = bw / RES, cellH = bh / RES;
    const gx = Math.floor((mx - bx0) / cellW);
    const gy = Math.floor((my - by0) / cellH);

    if (gx >= 0 && gx < RES && gy >= 0 && gy < RES && pointInPolygon(mx, my, polyRef.current)) {
      // Check if near anomaly
      let nearAnomaly = null;
      if (showAnomalies) {
        const anx = (mx - bx0) / bw, any = (my - by0) / bh;
        for (const m of anomalyMarkers) {
          const dist = Math.sqrt((anx - m.nx) ** 2 + (any - m.ny) ** 2);
          if (dist < 0.08) { nearAnomaly = m; break; }
        }
      }
      onCellHover?.({ value: grid[gy][gx], x: e.clientX, y: e.clientY, gx, gy, anomaly: nearAnomaly });
    } else {
      onCellHover?.(null);
    }
  }, [grid, onCellHover, showAnomalies, anomalyMarkers]);

  const gradientCSS = mode === 'ndvi'
    ? 'linear-gradient(to right, #d73027, #fc8d59, #fee08b, #d9ef8b, #66bd63, #1a9850)'
    : mode === 'ndwi'
    ? 'linear-gradient(to right, #d9ac77, #90cfd4, #48b4c8, #2882b8, #1a5276)'
    : mode === 'disease'
    ? 'linear-gradient(to right, #22c55e, #86efac, #fde68a, #fb923c, #ef4444, #991b1b)'
    : 'linear-gradient(to right, #8B4513, #CD853F, #D2B48C, #DAA520, #228B22)';

  const modeLabels = {
    ndvi: { low: t?.crops?.lowHealth || 'Stressed', high: t?.crops?.highHealth || 'Healthy', title: 'NDVI' },
    ndwi: { low: t?.crops?.lowWater || 'Dry', high: t?.crops?.highWater || 'Saturated', title: 'NDWI' },
    soil: { low: t?.crops?.poorSoil || 'Poor', high: t?.crops?.richSoil || 'Rich', title: t?.crops?.soilQuality || 'Soil Quality' },
    disease: { low: t?.crops?.healthy || 'Healthy', high: t?.crops?.infected || 'Infected', title: t?.crops?.diseaseRisk || 'Disease Risk' },
  };
  const ml = modeLabels[mode] || modeLabels.ndvi;

  return (
    <div className="relative">
      <div className="relative">
        <canvas
          ref={canvasRef}
          className="w-full rounded-xl cursor-crosshair"
          style={{ height: 480, background: '#f1f5f9' }}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => onCellHover?.(null)}
        />
        {/* Loading overlay */}
        {isLoading && (
          <div className="absolute inset-0 bg-white/50 rounded-xl backdrop-blur-sm flex items-center justify-center">
            <div className="flex flex-col items-center gap-3">
              <div className="w-8 h-8 border-4 border-green-200 border-t-green-600 rounded-full animate-spin" />
              <p className="text-sm text-gray-700 font-medium">Analyzing field data...</p>
            </div>
          </div>
        )}
      </div>
      <div className="mt-2.5 px-1">
        <div className="h-3 rounded-full shadow-inner" style={{ background: gradientCSS }} />
        <div className="flex justify-between mt-1">
          <span className="text-[10px] text-gray-400 font-medium">{ml.low}</span>
          <span className="text-[11px] text-gray-600 font-bold">{ml.title}</span>
          <span className="text-[10px] text-gray-400 font-medium">{ml.high}</span>
        </div>
      </div>
    </div>
  );
}

/* ─── Compute zones with % coverage (replaces stars) ──── */
function computeZones(grid, poly, bx0, by0, cellW, cellH, res, mode) {
  let totalCells = 0;
  const buckets = [
    { level: 'high', minV: 0.65, sumX: 0, sumY: 0, count: 0, value: 0 },
    { level: 'mid', minV: 0.4, maxV: 0.65, sumX: 0, sumY: 0, count: 0, value: 0 },
    { level: 'low', minV: 0, maxV: 0.4, sumX: 0, sumY: 0, count: 0, value: 0 },
  ];
  // For disease mode, invert: low value = healthy (good), high = risky
  const isDis = mode === 'disease';
  for (let gy = 0; gy < res; gy++) {
    for (let gx = 0; gx < res; gx++) {
      const cx = bx0 + (gx + 0.5) * cellW, cy = by0 + (gy + 0.5) * cellH;
      if (!pointInPolygon(cx, cy, poly)) continue;
      totalCells++;
      const v = grid[gy][gx];
      for (const b of buckets) {
        if (v >= b.minV && (b.maxV === undefined || v < b.maxV)) {
          b.sumX += cx; b.sumY += cy; b.count++; b.value += v; break;
        }
      }
    }
  }
  if (totalCells === 0) return [];
  const labels = isDis
    ? { high: 'High Risk', mid: 'Moderate', low: 'Healthy' }
    : { high: 'Optimal', mid: 'Moderate', low: 'At Risk' };
  return buckets.filter((b) => b.count > 8).map((b) => ({
    ...b,
    x: b.sumX / b.count,
    y: b.sumY / b.count,
    value: b.value / b.count,
    label: `${labels[b.level]} ${Math.round((b.count / totalCells) * 100)}%`,
    level: isDis ? (b.level === 'high' ? 'low' : b.level === 'low' ? 'high' : 'mid') : b.level,
  }));
}


/* ═══════════════════════════════════════════════════════════════
   3D ISOMETRIC FIELD CANVAS
   ═══════════════════════════════════════════════════════════════ */
function Field3DCanvas({ field, t }) {
  const canvasRef = useRef(null);
  const cropConf = CROP_CONFIG[field.cropType] || CROP_CONFIG.Wheat;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = rect.width, h = rect.height;
    canvas.width = w * dpr; canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr); ctx.clearRect(0, 0, w, h);

    // Sky
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.45);
    sky.addColorStop(0, '#87CEEB'); sky.addColorStop(1, '#E0F2FE');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h * 0.45);

    // Sun
    ctx.save(); ctx.fillStyle = '#FCD34D'; ctx.shadowColor = '#FCD34D'; ctx.shadowBlur = 30;
    ctx.beginPath(); ctx.arc(w - 60, 40, 22, 0, Math.PI * 2); ctx.fill(); ctx.restore();

    drawCloud(ctx, w * 0.15, 35, 0.7);
    drawCloud(ctx, w * 0.55, 55, 0.5);
    drawCloud(ctx, w * 0.8, 25, 0.6);

    const groundY = h * 0.42;
    const gg = ctx.createLinearGradient(0, groundY, 0, h);
    gg.addColorStop(0, '#7CCD7C'); gg.addColorStop(0.3, '#5BA55B'); gg.addColorStop(1, '#4A8C4A');
    ctx.fillStyle = gg; ctx.fillRect(0, groundY, w, h - groundY);

    const plotL = w * 0.08, plotR = w * 0.92;
    const plotT = groundY + 15, plotB = h - 25;
    const plotW = plotR - plotL, plotH = plotB - plotT;

    ctx.fillStyle = '#8B6914'; ctx.fillRect(plotL, plotB, plotW, 14);
    ctx.fillStyle = '#6B4C12'; ctx.fillRect(plotL, plotB + 14, plotW, 6);

    const fg = ctx.createLinearGradient(plotL, plotT, plotL, plotB);
    fg.addColorStop(0, '#5D8A3C'); fg.addColorStop(0.5, '#4A7A2E'); fg.addColorStop(1, '#3D6B24');
    ctx.fillStyle = fg; ctx.fillRect(plotL, plotT, plotW, plotH);

    ctx.strokeStyle = 'rgba(0,0,0,0.08)'; ctx.lineWidth = 1;
    for (let i = 1; i < cropConf.rows + 2; i++) {
      const fy = plotT + (plotH / (cropConf.rows + 2)) * i;
      ctx.beginPath(); ctx.moveTo(plotL, fy); ctx.lineTo(plotR, fy); ctx.stroke();
    }

    const rng = mulberry32(hashStr(field.id + '3d'));
    const rowGap = plotH / (cropConf.rows + 1);

    if (cropConf.spacing === 'orchard') {
      const cols = Math.floor(plotW / 45), colGap = plotW / (cols + 1);
      for (let r = 0; r < cropConf.rows; r++) {
        const y = plotT + rowGap * (r + 1);
        for (let c = 0; c < cols; c++) {
          const x = plotL + colGap * (c + 1) + (rng() - 0.5) * 6;
          drawTree(ctx, x, y, 18 + rng() * 10, 10 + rng() * 5, cropConf.trunk, cropConf.canopy, rng);
          if (field.cropType === 'Citrus' || field.cropType === 'Olive') {
            for (let f = 0; f < 2 + Math.floor(rng() * 3); f++) {
              ctx.fillStyle = field.cropType === 'Citrus' ? '#FFA500' : '#556B2F';
              ctx.beginPath(); ctx.arc(x + (rng() - 0.5) * 12, y - 16 + rng() * 8, 2, 0, Math.PI * 2); ctx.fill();
            }
          }
        }
      }
    } else if (cropConf.spacing === 'dense') {
      const cols = Math.floor(plotW / 8);
      for (let r = 0; r < cropConf.rows; r++) {
        const y = plotT + rowGap * (r + 0.8);
        for (let c = 0; c < cols; c++) {
          drawWheatStalk(ctx, plotL + 6 + c * (plotW / cols) + (rng() - 0.5) * 3, y, 14 + rng() * 8, cropConf.trunk, cropConf.canopy, rng);
        }
      }
    } else {
      const cols = Math.floor(plotW / 28), colGap = plotW / (cols + 1);
      for (let r = 0; r < cropConf.rows; r++) {
        const y = plotT + rowGap * (r + 1);
        for (let c = 0; c < cols; c++) {
          const x = plotL + colGap * (c + 1) + (rng() - 0.5) * 4;
          drawBushPlant(ctx, x, y, cropConf.trunk, cropConf.canopy, rng);
          if (field.cropType === 'Tomato') {
            for (let f = 0; f < 1 + Math.floor(rng() * 2); f++) {
              ctx.fillStyle = rng() > 0.3 ? '#DC143C' : '#FF6347';
              ctx.beginPath(); ctx.arc(x + (rng() - 0.5) * 8, y - 4 - rng() * 4, 2.5, 0, Math.PI * 2); ctx.fill();
            }
          }
        }
      }
    }

    // Irrigation
    ctx.setLineDash([4, 6]); ctx.strokeStyle = '#3B82F6'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(plotL + 10, plotT + plotH * 0.3); ctx.lineTo(plotR - 10, plotT + plotH * 0.3); ctx.stroke();
    ctx.setLineDash([]);
    for (let dx = plotL + 30; dx < plotR - 30; dx += 40) drawWaterDrop(ctx, dx + rng() * 10, plotT + plotH * 0.3 + 3, 3);

    // Label
    ctx.font = '700 13px Inter, system-ui, sans-serif';
    const cropLabel = `${cropConf.icon}  ${field.cropType}  ·  ${field.area} ha`;
    const ltw = ctx.measureText(cropLabel).width;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    roundRect(ctx, w / 2 - ltw / 2 - 12, h - 40, ltw + 24, 26, 8); ctx.fill();
    ctx.fillStyle = '#1e293b'; ctx.fillText(cropLabel, w / 2 - ltw / 2, h - 22);

    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 2;
    roundRect(ctx, 1, 1, w - 2, h - 2, 12); ctx.stroke();
  }, [field, cropConf]);

  return <canvas ref={canvasRef} className="w-full rounded-xl" style={{ height: 280, background: '#f8fafc' }} />;
}

/* Drawing helpers */
function drawTree(ctx, x, y, h, r, trunk, canopy, rng) {
  ctx.fillStyle = trunk; ctx.fillRect(x - 2, y - h + r, 4, h - r);
  ctx.fillStyle = canopy; ctx.globalAlpha = 0.85;
  ctx.beginPath(); ctx.arc(x, y - h + r * 0.5, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = lerpColor(canopy, '#ADFF2F', 0.2);
  ctx.beginPath(); ctx.arc(x - r * 0.3, y - h + r * 0.3, r * 0.7, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  ctx.beginPath(); ctx.ellipse(x, y + 2, r * 0.8, 3, 0, 0, Math.PI * 2); ctx.fill();
}
function drawWheatStalk(ctx, x, y, h, sc, hc, rng) {
  const sw = (rng() - 0.5) * 4;
  ctx.strokeStyle = sc; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + sw * 0.5, y - h * 0.6, x + sw, y - h); ctx.stroke();
  ctx.fillStyle = hc; ctx.beginPath(); ctx.ellipse(x + sw, y - h - 2, 2, 4, 0, 0, Math.PI * 2); ctx.fill();
}
function drawBushPlant(ctx, x, y, sc, lc, rng) {
  ctx.strokeStyle = sc; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 8); ctx.stroke();
  ctx.fillStyle = lc; ctx.globalAlpha = 0.8;
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(x + (rng() - 0.5) * 10, y - 6 - rng() * 6, 5, 3.5, rng() * Math.PI, 0, Math.PI * 2); ctx.fill(); }
  ctx.globalAlpha = 1;
}
function drawWaterDrop(ctx, x, y, s) {
  ctx.fillStyle = 'rgba(59,130,246,0.6)';
  ctx.beginPath(); ctx.moveTo(x, y - s); ctx.quadraticCurveTo(x + s, y, x, y + s); ctx.quadraticCurveTo(x - s, y, x, y - s); ctx.fill();
}
function drawCloud(ctx, x, y, sc) {
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath(); ctx.arc(x, y, 14 * sc, 0, Math.PI * 2); ctx.arc(x + 16 * sc, y - 4 * sc, 18 * sc, 0, Math.PI * 2); ctx.arc(x + 34 * sc, y, 12 * sc, 0, Math.PI * 2); ctx.fill();
}

/* ═══════════════════════════════════════════════════════════════
   PLANTING LAYOUT CANVAS
   ═══════════════════════════════════════════════════════════════ */
function PlantingLayoutCanvas({ field, t }) {
  const canvasRef = useRef(null);
  const cropConf = CROP_CONFIG[field.cropType] || CROP_CONFIG.Wheat;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !field.polygon?.length) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = rect.width, h = rect.height;
    canvas.width = w * dpr; canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr); ctx.clearRect(0, 0, w, h);

    const poly = normalizePolygon(field.polygon, w, h, 24);
    if (!poly.length) return;

    ctx.fillStyle = '#E8DCC8'; ctx.beginPath();
    poly.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]))); ctx.closePath(); ctx.fill();

    const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
    const bx0 = Math.min(...xs), by0 = Math.min(...ys), bx1 = Math.max(...xs), by1 = Math.max(...ys);
    const rng = mulberry32(hashStr(field.id + 'layout'));
    const spacing = cropConf.spacing === 'orchard' ? 28 : cropConf.spacing === 'dense' ? 10 : 18;
    const rowSp = cropConf.spacing === 'dense' ? 12 : spacing;

    let count = 0;
    for (let py = by0 + spacing / 2; py < by1; py += rowSp) {
      for (let px = bx0 + spacing / 2; px < bx1; px += spacing) {
        if (!pointInPolygon(px, py, poly)) continue;
        count++;
        const health = 0.5 + rng() * 0.5;
        ctx.fillStyle = lerpColor('#CD853F', cropConf.canopy, health);
        ctx.globalAlpha = 0.8;
        if (cropConf.spacing === 'orchard') {
          ctx.beginPath(); ctx.arc(px, py, 6 + rng() * 3, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = 'rgba(0,0,0,0.1)'; ctx.lineWidth = 1; ctx.stroke();
        } else if (cropConf.spacing === 'dense') {
          ctx.beginPath(); ctx.arc(px, py, 2, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.beginPath(); ctx.moveTo(px, py - 4); ctx.lineTo(px + 4, py); ctx.lineTo(px, py + 4); ctx.lineTo(px - 4, py); ctx.closePath(); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }

    ctx.strokeStyle = cropConf.color; ctx.lineWidth = 2.5; ctx.lineJoin = 'round';
    ctx.beginPath(); poly.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]))); ctx.closePath(); ctx.stroke();

    ctx.font = '600 11px Inter, system-ui, sans-serif';
    const label = `${cropConf.icon} ~${count} ${t?.crops?.plantsEstimate || 'plants'}`;
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(255,255,255,0.92)'; roundRect(ctx, w / 2 - tw / 2 - 10, h - 30, tw + 20, 22, 6); ctx.fill();
    ctx.fillStyle = '#334155'; ctx.fillText(label, w / 2 - tw / 2, h - 14);
  }, [field, cropConf, t]);

  return <canvas ref={canvasRef} className="w-full rounded-xl" style={{ height: 200, background: '#faf7f2' }} />;
}


/* ═══════════════════════════════════════════════════════════════
   DYNAMIC SOIL CROSS-SECTION CANVAS (per soil type)
   ═══════════════════════════════════════════════════════════════ */
function SoilCrossSectionCanvas({ soilType, t }) {
  const canvasRef = useRef(null);
  const layers = SOIL_LAYER_PROFILES[soilType] || SOIL_LAYER_PROFILES['Limoneux'];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = rect.width, h = rect.height;
    canvas.width = w * dpr; canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr); ctx.clearRect(0, 0, w, h);

    const marginL = 44, marginR = 160;
    const drawW = w - marginL - marginR;
    const drawH = h - 30;
    let cy = 14;
    const rng = mulberry32(hashStr(soilType));

    // ─── Grass surface ───
    ctx.fillStyle = '#4ade80'; ctx.fillRect(marginL, cy, drawW, 7);
    for (let gx = marginL + 4; gx < marginL + drawW - 4; gx += 6) {
      const gh = 5 + rng() * 7;
      ctx.strokeStyle = rng() > 0.5 ? '#22c55e' : '#16a34a';
      ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(gx, cy);
      ctx.quadraticCurveTo(gx + (rng() - 0.5) * 5, cy - gh, gx + (rng() - 0.5) * 3, cy - gh - 2);
      ctx.stroke();
    }
    cy += 7;

    // ─── Soil layers ───
    layers.forEach((layer, li) => {
      const layerH = drawH * layer.height;
      const tName = t?.crops?.[layer.key] || layer.label;
      const tDepth = layer.depth;

      // Gradient fill
      const grad = ctx.createLinearGradient(marginL, cy, marginL, cy + layerH);
      grad.addColorStop(0, layer.color);
      grad.addColorStop(1, lerpColor(layer.color, '#1a1a1a', 0.18));
      ctx.fillStyle = grad;
      ctx.fillRect(marginL, cy, drawW, layerH);

      // ─── Dynamic texture particles per type ───
      ctx.globalAlpha = 0.2;
      const particleCount = layer.texture === 'rock' || layer.texture === 'limestone' || layer.texture === 'sandstone' ? 40 : 50;
      for (let i = 0; i < particleCount; i++) {
        const px = marginL + rng() * drawW;
        const py = cy + rng() * layerH;

        switch (layer.texture) {
          case 'organic': {
            // Dark humus spots + organic matter
            ctx.fillStyle = rng() > 0.5 ? '#2d1b0e' : '#5c3d28';
            ctx.beginPath(); ctx.arc(px, py, 1 + rng() * 2.5, 0, Math.PI * 2); ctx.fill();
            // Tiny root fragments
            if (rng() > 0.7) {
              ctx.strokeStyle = '#8B6914'; ctx.lineWidth = 0.8;
              ctx.beginPath(); ctx.moveTo(px, py);
              ctx.lineTo(px + (rng() - 0.5) * 8, py + rng() * 6); ctx.stroke();
            }
            break;
          }
          case 'clay-calc': case 'clay-silt': {
            // Dense clay spots with white calc specks
            ctx.fillStyle = '#6B5B4F';
            ctx.beginPath(); ctx.arc(px, py, 1.5 + rng() * 2, 0, Math.PI * 2); ctx.fill();
            if (rng() > 0.6) {
              ctx.fillStyle = 'rgba(255,255,255,0.5)';
              ctx.beginPath(); ctx.arc(px + 3, py + 2, 1, 0, Math.PI * 2); ctx.fill();
            }
            break;
          }
          case 'calc-nodules': {
            // White calcium nodules
            ctx.fillStyle = 'rgba(255,255,255,0.6)';
            const ns = 2 + rng() * 4;
            ctx.beginPath(); ctx.ellipse(px, py, ns, ns * 0.7, rng() * Math.PI, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,0.1)'; ctx.lineWidth = 0.5; ctx.stroke();
            break;
          }
          case 'silt': case 'alluvial': {
            // Fine silt particles
            ctx.fillStyle = '#7A6548';
            ctx.beginPath(); ctx.arc(px, py, 0.8 + rng() * 1.5, 0, Math.PI * 2); ctx.fill();
            break;
          }
          case 'sand': case 'coarse-sand': {
            // Sand grains of varying size
            const gs = layer.texture === 'coarse-sand' ? 1.5 + rng() * 3 : 0.8 + rng() * 1.8;
            ctx.fillStyle = rng() > 0.5 ? '#C4A882' : '#B8976A';
            ctx.beginPath(); ctx.arc(px, py, gs, 0, Math.PI * 2); ctx.fill();
            break;
          }
          case 'clay-sand': {
            ctx.fillStyle = rng() > 0.5 ? '#8B7355' : '#C4A882';
            const s = 1 + rng() * 2;
            ctx.beginPath(); ctx.arc(px, py, s, 0, Math.PI * 2); ctx.fill();
            break;
          }
          case 'iron-pan': {
            // Rust-colored iron spots
            ctx.fillStyle = rng() > 0.5 ? '#CD5C1C' : '#A0522D';
            ctx.beginPath(); ctx.arc(px, py, 1.5 + rng() * 3, 0, Math.PI * 2); ctx.fill();
            break;
          }
          case 'gleyed': {
            // Blue-grey gleyed patches
            ctx.fillStyle = rng() > 0.5 ? '#8B9178' : '#7A8B6F';
            ctx.beginPath(); ctx.ellipse(px, py, 2 + rng() * 3, 1.5 + rng() * 2, rng(), 0, Math.PI * 2); ctx.fill();
            break;
          }
          case 'limestone': case 'sandstone': {
            // Angular rock fragments
            ctx.fillStyle = layer.texture === 'limestone' ? '#D4C5A9' : '#C8B898';
            const rs = 2 + rng() * 5;
            ctx.fillRect(px, py, rs * 1.5, rs * 0.8);
            ctx.strokeStyle = 'rgba(0,0,0,0.08)'; ctx.lineWidth = 0.5;
            ctx.strokeRect(px, py, rs * 1.5, rs * 0.8);
            break;
          }
          case 'gravel': {
            // Rounded gravel stones
            ctx.fillStyle = rng() > 0.5 ? '#9CA3AF' : '#78716C';
            const gs2 = 2 + rng() * 4;
            ctx.beginPath(); ctx.ellipse(px, py, gs2, gs2 * 0.7, rng(), 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,0.1)'; ctx.lineWidth = 0.5; ctx.stroke();
            break;
          }
          case 'rock': default: {
            ctx.fillStyle = '#6B7280';
            ctx.fillRect(px, py, 2 + rng() * 5, 1.5 + rng() * 3);
            break;
          }
        }
      }
      ctx.globalAlpha = 1;

      // Root system in top 2 layers
      if (li < 2) {
        ctx.strokeStyle = '#8B6914'; ctx.lineWidth = li === 0 ? 1.8 : 1;
        ctx.globalAlpha = li === 0 ? 0.35 : 0.15;
        const rootCount = li === 0 ? 6 : 3;
        for (let r = 0; r < rootCount; r++) {
          const rx = marginL + drawW * (0.12 + r * (0.76 / rootCount));
          ctx.beginPath(); ctx.moveTo(rx, cy);
          ctx.bezierCurveTo(rx + (rng() - 0.5) * 15, cy + layerH * 0.35, rx + (rng() - 0.5) * 20, cy + layerH * 0.65, rx + (rng() - 0.5) * 10, cy + layerH * 0.95);
          ctx.stroke();
          // Tiny root hairs
          if (li === 0) {
            for (let rh = 0; rh < 3; rh++) {
              const rhy = cy + layerH * (0.2 + rng() * 0.6);
              ctx.beginPath(); ctx.moveTo(rx + (rng() - 0.5) * 8, rhy);
              ctx.lineTo(rx + (rng() - 0.5) * 18, rhy + rng() * 6); ctx.stroke();
            }
          }
        }
        ctx.globalAlpha = 1;
      }

      // Wavy layer separator
      ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 1.2;
      ctx.beginPath();
      const sepY = cy + layerH;
      ctx.moveTo(marginL, sepY);
      for (let sx = marginL; sx <= marginL + drawW; sx += 6) {
        ctx.lineTo(sx, sepY + Math.sin(sx * 0.08 + li) * 2.5);
      }
      ctx.stroke();

      // ─── Right-side labels ───
      const labelX = marginL + drawW + 10;
      const labelY = cy + layerH / 2;

      // Colored indicator dot
      ctx.fillStyle = layer.color;
      ctx.beginPath(); ctx.arc(labelX, labelY - 2, 4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.15)'; ctx.lineWidth = 0.8; ctx.stroke();

      ctx.font = '600 9px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#334155';
      ctx.fillText(tName, labelX + 10, labelY + 2);
      ctx.font = '400 8px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(tDepth, labelX + 10, labelY + 14);

      // Depth ruler left
      ctx.fillStyle = '#94a3b8'; ctx.font = '500 7px Inter, system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(layer.depth.split('-')[0] || '0', marginL - 6, cy + 10);
      ctx.textAlign = 'left';

      cy += layerH;
    });

    // Border
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.5;
    roundRect(ctx, 1, 1, w - 2, h - 2, 10); ctx.stroke();

  }, [soilType, layers, t]);

  return <canvas ref={canvasRef} className="w-full" style={{ height: 300, background: '#fafaf9' }} />;
}


/* ═══════════════════════════════════════════════════════════════
   SOIL COMPOSITION CHART (canvas)
   ═══════════════════════════════════════════════════════════════ */
function SoilCompositionChart({ profile, t }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = rect.width, h = rect.height;
    canvas.width = w * dpr; canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr); ctx.clearRect(0, 0, w, h);

    const [clay, silt, sand] = profile.texture;
    const total = clay + silt + sand;
    const segs = [
      { label: t?.crops?.clay || 'Clay', pct: clay / total, color: '#B45309' },
      { label: t?.crops?.silt || 'Silt', pct: silt / total, color: '#D97706' },
      { label: t?.crops?.sand || 'Sand', pct: sand / total, color: '#F59E0B' },
    ];

    const barY = 20, barH = 32;
    let x = 20; const barW = w - 40;
    segs.forEach((s) => {
      const sw = barW * s.pct;
      ctx.fillStyle = s.color;
      roundRect(ctx, x, barY, sw - 1, barH, 4); ctx.fill();
      ctx.font = '700 11px Inter, system-ui, sans-serif'; ctx.fillStyle = '#fff';
      const ls = `${s.label} ${(s.pct * 100).toFixed(0)}%`;
      const tw = ctx.measureText(ls).width;
      if (sw > tw + 10) ctx.fillText(ls, x + sw / 2 - tw / 2, barY + barH / 2 + 4);
      x += sw;
    });

    let lx = 20; ctx.font = '500 10px Inter, system-ui, sans-serif';
    segs.forEach((s) => {
      ctx.fillStyle = s.color; ctx.fillRect(lx, barY + barH + 14, 10, 10);
      ctx.fillStyle = '#475569'; ctx.fillText(`${s.label}: ${(s.pct * 100).toFixed(0)}%`, lx + 14, barY + barH + 23);
      lx += ctx.measureText(`${s.label}: ${(s.pct * 100).toFixed(0)}%`).width + 28;
    });
  }, [profile, t]);

  return <canvas ref={canvasRef} className="w-full" style={{ height: 90, background: '#fafaf9' }} />;
}


/* ═══════════════════════════════════════════════════════════════
   MAIN COMPONENT: FieldDetailView
   ═══════════════════════════════════════════════════════════════ */
export default function FieldDetailView({ field, predictions, isLoading, onClose, t }) {
  const [mapMode, setMapMode] = useState('ndvi');
  const [hoveredCell, setHoveredCell] = useState(null);
  const [activeTab, setActiveTab] = useState('heatmap');
  const [showAnomalies, setShowAnomalies] = useState(true);

  const cropConf = CROP_CONFIG[field.cropType] || CROP_CONFIG.Wheat;
  const soilProfile = SOIL_PROFILES[field.soilType] || SOIL_PROFILES['Limoneux'];
  const diseases = field.diseaseDetections || [];
  const anomalies = ANOMALY_TYPES[field.cropType] || ANOMALY_TYPES.Wheat;

  // zone data
  const zoneData = useMemo(() => {
    const names = [
      t?.crops?.zoneNorth || 'North Zone',
      t?.crops?.zoneCenter || 'Center Zone',
      t?.crops?.zoneSouth || 'South Zone',
    ];

    const zoneFactors = [1.06, 1.0, 0.94];
    const areaShares = [0.34, 0.33, 0.33];

    const baseNdvi = predictions?.ndvi_stats?.mean ?? field.ndvi ?? 0.5;
    const baseNdwi = predictions?.ndwi_stats?.mean ?? field.ndwi ?? 0.45;
    const baseSoil = predictions?.soil_stats?.mean ?? 0.6;

    return names.map((name, i) => {
      const ndvi = Math.max(0, Math.min(1, baseNdvi * zoneFactors[i]));
      const moisture = Math.max(0, Math.min(100, baseNdwi * 100 * zoneFactors[i]));
      const soilScore = Math.max(0, Math.min(1, baseSoil * zoneFactors[i]));

      const suitability = soilScore >= 0.72 ? 'excellent' : soilScore >= 0.52 ? 'good' : 'moderate';
      const bestCrop = ndvi >= 0.5 ? field.cropType : 'Legumes';

      return {
        name,
        ndvi,
        soilScore,
        moisture,
        suitability,
        bestCrop,
        area: (field.area * areaShares[i]).toFixed(1),
      };
    });
  }, [field, predictions, t]);

  const tabs = [
    { key: 'heatmap', icon: Eye, label: t?.crops?.heatmapTab || 'Heatmap' },
    { key: 'soil', icon: Mountain, label: t?.crops?.soilTab || 'Soil' },
    { key: 'planting', icon: Sprout, label: t?.crops?.plantingTab || 'Planting' },
    { key: '3d', icon: Layers, label: t?.crops?.view3dTab || '3D View' },
  ];

  const suitColor = (s) => s === 'excellent' ? 'text-green-600 bg-green-50' : s === 'good' ? 'text-amber-600 bg-amber-50' : 'text-orange-600 bg-orange-50';
  const suitLabel = (s) => s === 'excellent' ? (t?.crops?.excellent || 'Excellent') : s === 'good' ? (t?.crops?.good || 'Good') : (t?.crops?.moderate || 'Moderate');
  const sevColor = (s) => s === 'CRITICAL' || s === 'HIGH' ? 'bg-red-100 text-red-700' : s === 'MEDIUM' ? 'bg-amber-100 text-amber-700' : 'bg-yellow-100 text-yellow-700';
  const typeIcon = (tp) => tp === 'pest' ? Bug : tp === 'disease' ? AlertTriangle : Zap;

  return (
    <div className="space-y-3 animate-in fade-in duration-300">
      {/* ─── Header ─── */}
      <div className="bg-white rounded-xl border border-gray-100 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3 flex-1">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center text-xl" style={{ backgroundColor: `${cropConf.color}20` }}>
              {cropConf.icon}
            </div>
            <div className="flex-1">
              <h2 className="text-base font-bold text-gray-900">{field.name}</h2>
              <p className="text-xs text-gray-500">{field.cropType} · {field.area} ha · {field.soilType}</p>
              
              {/* Prediction stats badges */}
              {predictions && (
                <div className="flex items-center gap-2 mt-2">
                  <span className="inline-flex items-center gap-1 px-2 py-1 bg-green-50 rounded-lg border border-green-200">
                    <span className="text-[10px] font-bold text-green-700">NDVI:</span>
                    <span className="text-xs font-semibold text-green-800">{predictions.ndvi_stats?.mean?.toFixed(2) || '—'}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-1 bg-blue-50 rounded-lg border border-blue-200">
                    <span className="text-[10px] font-bold text-blue-700">NDWI:</span>
                    <span className="text-xs font-semibold text-blue-800">{predictions.ndwi_stats?.mean?.toFixed(2) || '—'}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-1 bg-amber-50 rounded-lg border border-amber-200">
                    <span className="text-[10px] font-bold text-amber-700">Soil:</span>
                    <span className="text-xs font-semibold text-amber-800">{predictions.soil_stats?.mean?.toFixed(2) || '—'}</span>
                  </span>
                </div>
              )}
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-xl transition" title={t?.crops?.backToMap || 'Back to map'}>
            <X className="w-4 h-4 text-gray-500" />
          </button>
        </div>
        <div className="flex items-center gap-1 mt-3 bg-gray-50 rounded-xl p-1">
          {tabs.map(({ key, icon: Icon, label }) => (
            <button key={key} onClick={() => setActiveTab(key)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all flex-1 justify-center ${activeTab === key ? 'bg-white text-green-700 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
              <Icon className="w-3.5 h-3.5" />{label}
            </button>
          ))}
        </div>
      </div>

      {/* ═══════════ HEATMAP TAB ═══════════ */}
      {activeTab === 'heatmap' && (
        <div className="space-y-3">
          {/* Mode selector + anomaly toggle */}
          <div className="bg-white rounded-xl border border-gray-100 p-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-gray-700">{t?.crops?.analysisMode || 'Analysis'}:</span>
                <div className="flex items-center bg-gray-100 rounded-lg p-0.5">
                  {['ndvi', 'ndwi', 'soil', 'disease'].map((m) => (
                    <button key={m} onClick={() => setMapMode(m)}
                      className={`px-3 py-1.5 rounded-md text-[11px] font-semibold transition-all ${mapMode === m
                        ? `bg-white shadow-sm ${m === 'ndvi' ? 'text-green-700' : m === 'ndwi' ? 'text-blue-700' : m === 'disease' ? 'text-red-700' : 'text-amber-700'}`
                        : 'text-gray-500 hover:text-gray-700'}`}>
                      {m === 'ndvi' ? 'NDVI' : m === 'ndwi' ? 'NDWI' : m === 'disease' ? (t?.crops?.diseaseRisk || 'Disease Risk') : (t?.crops?.soilQuality || 'Soil Quality')}
                    </button>
                  ))}
                </div>
              </div>
              <button onClick={() => setShowAnomalies(!showAnomalies)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all border ${showAnomalies ? 'bg-red-50 text-red-700 border-red-200' : 'bg-gray-50 text-gray-500 border-gray-200'}`}>
                <Bug className="w-3.5 h-3.5" />
                {t?.crops?.showThreats || 'Threats & Anomalies'}
              </button>
            </div>
          </div>

          {/* Large interactive heatmap */}
          <div className="bg-white rounded-xl border border-gray-100 p-4 relative">
            <LargeHeatmapCanvas field={field} mode={mapMode} predictions={predictions} isLoading={isLoading} t={t} onCellHover={setHoveredCell} showAnomalies={showAnomalies} />
            {hoveredCell && (
              <div className="fixed z-50 pointer-events-none" style={{ left: hoveredCell.x + 14, top: hoveredCell.y - 40 }}>
                <div className="bg-gray-900 text-white text-[10px] px-3 py-2 rounded-xl shadow-xl space-y-0.5 min-w-[140px]">
                  <div className="flex justify-between">
                    <span className="text-gray-400">{mapMode === 'soil' ? (t?.crops?.soilQuality || 'Quality') : mapMode === 'disease' ? (t?.crops?.diseaseRisk || 'Risk') : mapMode.toUpperCase()}</span>
                    <span className="font-bold text-white">{hoveredCell.value.toFixed(3)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">{t?.crops?.gridCell || 'Cell'}</span>
                    <span className="text-gray-300">[{hoveredCell.gx},{hoveredCell.gy}]</span>
                  </div>
                  {hoveredCell.anomaly && (
                    <div className="border-t border-gray-700 pt-1 mt-1">
                      <p className="text-amber-400 font-semibold">{hoveredCell.anomaly.icon} {hoveredCell.anomaly.name}</p>
                      <p className="text-gray-400">{t?.crops?.severity || 'Severity'}: <span className="text-red-400">{hoveredCell.anomaly.severity}</span></p>
                      {hoveredCell.anomaly.confidence && <p className="text-gray-400">{t?.crops?.confidence || 'Confidence'}: {hoveredCell.anomaly.confidence}%</p>}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Disease & pest panel */}
          {(diseases.length > 0 || anomalies.length > 0) && (
            <div className="bg-white rounded-xl border border-gray-100 p-4">
              <h3 className="text-xs font-bold text-gray-800 mb-3 flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-red-500" />
                {t?.crops?.threatAnalysis || 'Threat Analysis — Diseases, Pests & Anomalies'}
              </h3>

              {/* Detected diseases from backend */}
              {diseases.length > 0 && (
                <div className="space-y-2 mb-3">
                  <p className="text-[10px] font-semibold text-red-600 uppercase tracking-wider">{t?.crops?.confirmedDetections || 'Confirmed Detections'}</p>
                  {diseases.map((d, i) => (
                    <div key={i} className="bg-red-50/60 rounded-xl p-3 border border-red-100">
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-base">🦠</span>
                          <div>
                            <p className="text-xs font-bold text-gray-900">{d.diseaseName}</p>
                            <p className="text-[10px] text-gray-500 mt-0.5 line-clamp-2">{d.description}</p>
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold ${sevColor(d.severity)}`}>{d.severity}</span>
                      </div>
                      <div className="mt-2 flex items-center gap-3">
                        <div className="flex items-center gap-1 text-[10px]">
                          <Eye className="w-3 h-3 text-blue-500" />
                          <span className="text-gray-500">{t?.crops?.confidence || 'Confidence'}:</span>
                          <span className="font-bold text-gray-800">{d.confidence}%</span>
                        </div>
                        <div className="h-1.5 flex-1 bg-gray-200 rounded-full overflow-hidden">
                          <div className="h-full rounded-full" style={{ width: `${d.confidence}%`, background: d.confidence > 80 ? '#ef4444' : '#f59e0b' }} />
                        </div>
                      </div>
                      {d.treatment && (
                        <div className="mt-2 bg-green-50 rounded-lg p-2 text-[10px]">
                          <span className="text-green-700 font-semibold">💊 {t?.crops?.treatment || 'Treatment'}:</span>
                          <span className="text-green-800 ml-1">{d.treatment}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Pest & anomaly risk assessment */}
              <div className="space-y-1.5">
                <p className="text-[10px] font-semibold text-amber-600 uppercase tracking-wider">{t?.crops?.riskAssessment || 'Risk Assessment — Pests & Anomalies'}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {anomalies.map((a, i) => {
                    const TIcon = typeIcon(a.type);
                    const riskPct = Math.round(a.risk * 100);
                    return (
                      <div key={i} className="bg-gray-50 rounded-lg p-2.5 border border-gray-100 hover:border-amber-200 transition">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="text-sm">{a.icon}</span>
                            <div>
                              <p className="text-[11px] font-semibold text-gray-800">{a.name}</p>
                              <p className="text-[9px] text-gray-400 capitalize">{a.type === 'pest' ? (t?.crops?.pest || 'Pest') : a.type === 'disease' ? (t?.crops?.diseaseType || 'Disease') : (t?.crops?.anomaly || 'Anomaly')}</p>
                            </div>
                          </div>
                          <div className="text-right">
                            <p className={`text-xs font-bold ${riskPct > 60 ? 'text-red-600' : riskPct > 40 ? 'text-amber-600' : 'text-green-600'}`}>{riskPct}%</p>
                            <p className="text-[8px] text-gray-400">{t?.crops?.riskLevel || 'risk'}</p>
                          </div>
                        </div>
                        <div className="mt-1.5 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                          <div className="h-full rounded-full transition-all" style={{ width: `${riskPct}%`, background: riskPct > 60 ? '#ef4444' : riskPct > 40 ? '#f59e0b' : '#22c55e' }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Zone analysis cards */}
          <div className="bg-white rounded-xl border border-gray-100 p-4">
            <h3 className="text-xs font-bold text-gray-800 mb-3 flex items-center gap-1.5">
              <Shovel className="w-3.5 h-3.5 text-amber-600" />
              {t?.crops?.zoneAnalysis || 'Zone Analysis — Best Planting Areas'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {zoneData.map((z, i) => (
                <div key={i} className="bg-gray-50 rounded-lg p-3 space-y-2 border border-gray-100 hover:border-green-200 transition">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-gray-800">{z.name}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold ${suitColor(z.suitability)}`}>{suitLabel(z.suitability)}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 text-center">
                    <div><p className="text-[9px] text-gray-400">NDVI</p><p className="text-xs font-bold text-green-700">{z.ndvi.toFixed(2)}</p></div>
                    <div><p className="text-[9px] text-gray-400">{t?.crops?.moisture || 'Moisture'}</p><p className="text-xs font-bold text-blue-700">{z.moisture.toFixed(0)}%</p></div>
                    <div><p className="text-[9px] text-gray-400">{t?.crops?.area || 'Area'}</p><p className="text-xs font-bold text-gray-700">{z.area} ha</p></div>
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px]">
                    <Sprout className="w-3 h-3 text-green-500" />
                    <span className="text-gray-500">{t?.crops?.bestFor || 'Best for'}:</span>
                    <span className="font-semibold text-gray-800">{z.bestCrop}</span>
                  </div>
                  <div className="w-full h-1.5 bg-gray-200 rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all" style={{ width: `${z.soilScore * 100}%`, background: z.soilScore > 0.7 ? '#22c55e' : z.soilScore > 0.5 ? '#f59e0b' : '#ef4444' }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ═══════════ SOIL TAB ═══════════ */}
      {activeTab === 'soil' && (
        <div className="space-y-3">
          {/* Predictions Summary (if available) */}
          {predictions && (
            <div className="bg-white rounded-xl border border-gray-100 p-4">
              <h3 className="text-xs font-bold text-gray-800 mb-3 flex items-center gap-1.5">
                <Sun className="w-3.5 h-3.5 text-green-600" />
                {t?.crops?.mlPredictions || 'ML Model Predictions'}
                <span className="ml-auto text-[9px] font-normal text-gray-500 flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-green-500"></span>
                  {predictions.satelliteSource && `From ${predictions.satelliteSource}`}
                </span>
              </h3>
              
              <div className="grid grid-cols-3 gap-3">
                {/* NDVI Stats */}
                <div className="bg-gradient-to-br from-green-50 to-green-100/50 rounded-lg p-3 border border-green-200">
                  <p className="text-[10px] font-semibold text-green-700 uppercase tracking-wider mb-2">{t?.crops?.ndvi || 'NDVI'}</p>
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className="text-[9px] text-gray-600">{t?.crops?.mean || 'Mean'}:</span>
                      <span className="text-xs font-bold text-green-700">{predictions.ndvi_stats?.mean?.toFixed(3) || '—'}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[9px] text-gray-600">{t?.crops?.min || 'Min'}:</span>
                      <span className="text-xs font-bold text-gray-700">{predictions.ndvi_stats?.min?.toFixed(3) || '—'}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[9px] text-gray-600">{t?.crops?.max || 'Max'}:</span>
                      <span className="text-xs font-bold text-gray-700">{predictions.ndvi_stats?.max?.toFixed(3) || '—'}</span>
                    </div>
                  </div>
                </div>

                {/* NDWI Stats */}
                <div className="bg-gradient-to-br from-blue-50 to-blue-100/50 rounded-lg p-3 border border-blue-200">
                  <p className="text-[10px] font-semibold text-blue-700 uppercase tracking-wider mb-2">{t?.crops?.ndwi || 'NDWI'}</p>
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className="text-[9px] text-gray-600">{t?.crops?.mean || 'Mean'}:</span>
                      <span className="text-xs font-bold text-blue-700">{predictions.ndwi_stats?.mean?.toFixed(3) || '—'}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[9px] text-gray-600">{t?.crops?.min || 'Min'}:</span>
                      <span className="text-xs font-bold text-gray-700">{predictions.ndwi_stats?.min?.toFixed(3) || '—'}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[9px] text-gray-600">{t?.crops?.max || 'Max'}:</span>
                      <span className="text-xs font-bold text-gray-700">{predictions.ndwi_stats?.max?.toFixed(3) || '—'}</span>
                    </div>
                  </div>
                </div>

                {/* Soil Quality Stats */}
                <div className="bg-gradient-to-br from-amber-50 to-amber-100/50 rounded-lg p-3 border border-amber-200">
                  <p className="text-[10px] font-semibold text-amber-700 uppercase tracking-wider mb-2">{t?.crops?.soilQuality || 'Soil Quality'}</p>
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className="text-[9px] text-gray-600">{t?.crops?.mean || 'Mean'}:</span>
                      <span className="text-xs font-bold text-amber-700">{predictions.soil_stats?.mean?.toFixed(3) || '—'}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[9px] text-gray-600">{t?.crops?.min || 'Min'}:</span>
                      <span className="text-xs font-bold text-gray-700">{predictions.soil_stats?.min?.toFixed(3) || '—'}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[9px] text-gray-600">{t?.crops?.max || 'Max'}:</span>
                      <span className="text-xs font-bold text-gray-700">{predictions.soil_stats?.max?.toFixed(3) || '—'}</span>
                    </div>
                  </div>
                </div>
              </div>
              
              {predictions.fetchedAt && (
                <p className="text-[9px] text-gray-500 mt-3 text-center">
                  {t?.crops?.lastUpdated || 'Last updated'}: {new Date(predictions.fetchedAt).toLocaleString()}
                </p>
              )}
            </div>
          )}

          <div className="bg-white rounded-xl border border-gray-100 p-4">
            <h3 className="text-xs font-bold text-gray-800 mb-3 flex items-center gap-1.5">
              <Mountain className="w-3.5 h-3.5 text-amber-600" />{t?.crops?.soilComposition || 'Soil Composition'}
            </h3>
            <SoilCompositionChart profile={soilProfile} t={t} />
          </div>

          <div className="bg-white rounded-xl border border-gray-100 p-4">
            <h3 className="text-xs font-bold text-gray-800 mb-3 flex items-center gap-1.5">
              <Sprout className="w-3.5 h-3.5 text-green-600" />{t?.crops?.soilNutrients || 'Soil Nutrients & Properties'}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {[
                { label: 'pH', value: soilProfile.ph, unit: '', icon: Droplets, color: 'blue', max: 14, optimal: [6.0, 7.5] },
                { label: t?.crops?.organicMatter || 'Organic matter', value: soilProfile.organic, unit: '%', icon: Sprout, color: 'green', max: 6, optimal: [2.5, 5] },
                { label: t?.crops?.nitrogen || 'Nitrogen (N)', value: soilProfile.nitrogen, unit: ' mg/kg', icon: Sprout, color: 'emerald', max: 80, optimal: [40, 70] },
                { label: t?.crops?.phosphorus || 'Phosphorus (P)', value: soilProfile.phosphorus, unit: ' mg/kg', icon: Sun, color: 'amber', max: 50, optimal: [20, 40] },
                { label: t?.crops?.potassium || 'Potassium (K)', value: soilProfile.potassium, unit: ' mg/kg', icon: ThermometerSun, color: 'orange', max: 300, optimal: [150, 250] },
                { label: 'CEC', value: soilProfile.cec, unit: ' meq/100g', icon: Wind, color: 'purple', max: 40, optimal: [15, 30] },
                { label: t?.crops?.drainage || 'Drainage', value: soilProfile.drainage, unit: '', icon: Droplets, color: 'cyan', isText: true },
                { label: t?.crops?.soilType || 'Soil type', value: field.soilType, unit: '', icon: Mountain, color: 'stone', isText: true },
              ].map((n, i) => (
                <div key={i} className="bg-gray-50 rounded-xl p-3 space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <n.icon className={`w-3.5 h-3.5 text-${n.color}-500`} />
                    <span className="text-[10px] text-gray-500 font-medium">{n.label}</span>
                  </div>
                  {n.isText ? (
                    <p className="text-sm font-bold text-gray-800">{n.value}</p>
                  ) : (
                    <>
                      <p className="text-lg font-bold text-gray-900">{n.value}{n.unit}</p>
                      <div className="w-full h-1.5 bg-gray-200 rounded-full overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${Math.min((n.value / n.max) * 100, 100)}%`, background: n.value >= n.optimal[0] && n.value <= n.optimal[1] ? '#22c55e' : '#f59e0b' }} />
                      </div>
                      <p className="text-[8px] text-gray-400">{t?.crops?.optimal || 'Optimal'}: {n.optimal[0]}–{n.optimal[1]}{n.unit}</p>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-gray-100 p-4">
            <h3 className="text-xs font-bold text-gray-800 mb-3 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-stone-600" />{t?.crops?.soilProfile || 'Soil Profile Cross-Section'}
              <span className="ml-auto text-[9px] text-gray-400 font-normal italic">{field.soilType}</span>
            </h3>
            <SoilCrossSectionCanvas soilType={field.soilType} t={t} />
          </div>
        </div>
      )}

      {/* ═══════════ PLANTING TAB ═══════════ */}
      {activeTab === 'planting' && (
        <div className="space-y-3">
          <div className="bg-white rounded-xl border border-gray-100 p-4">
            <h3 className="text-xs font-bold text-gray-800 mb-3 flex items-center gap-1.5">
              <Sprout className="w-3.5 h-3.5 text-green-600" />{t?.crops?.plantingLayout || 'Planting Layout — Top View'}
            </h3>
            <PlantingLayoutCanvas field={field} t={t} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-white rounded-xl border border-gray-100 p-4 space-y-2">
              <h4 className="text-xs font-bold text-gray-700 flex items-center gap-1.5"><Sprout className="w-3.5 h-3.5 text-green-500" />{t?.crops?.plantingDetails || 'Planting Details'}</h4>
              {[
                [t?.crops?.cropType || 'Crop', `${cropConf.icon} ${field.cropType}`],
                [t?.crops?.pattern || 'Pattern', cropConf.spacing === 'orchard' ? (t?.crops?.orchardGrid || 'Orchard Grid') : cropConf.spacing === 'dense' ? (t?.crops?.denseBroadcast || 'Dense Broadcast') : (t?.crops?.rowPlanting || 'Row Planting')],
                [t?.crops?.rowSpacing || 'Row spacing', cropConf.spacing === 'orchard' ? '6-8m' : cropConf.spacing === 'dense' ? '15-20cm' : '40-60cm'],
                [t?.crops?.plantSpacing || 'Plant spacing', cropConf.spacing === 'orchard' ? '6-8m' : cropConf.spacing === 'dense' ? '3-5cm' : '25-40cm'],
                [t?.crops?.density || 'Density', cropConf.spacing === 'orchard' ? '150-280/ha' : cropConf.spacing === 'dense' ? '3M-5M/ha' : '25K-60K/ha'],
              ].map(([l, v], i) => (
                <div key={i} className="flex justify-between text-xs"><span className="text-gray-500">{l}</span><span className="font-medium text-gray-800">{v}</span></div>
              ))}
            </div>
            <div className="bg-white rounded-xl border border-gray-100 p-4 space-y-2">
              <h4 className="text-xs font-bold text-gray-700 flex items-center gap-1.5"><Sun className="w-3.5 h-3.5 text-amber-500" />{t?.crops?.growingConditions || 'Growing Conditions'}</h4>
              {[
                [t?.crops?.season || 'Season', field.cropType === 'Date Palm' ? (t?.crops?.annual || 'Annual') : field.cropType === 'Wheat' ? (t?.crops?.winter || 'Winter') : (t?.crops?.spring || 'Spring') + ' → ' + (t?.crops?.summer || 'Summer')],
                [t?.crops?.waterNeed || 'Water need', field.cropType === 'Date Palm' ? (t?.crops?.veryHigh || 'Very high') : field.ndwi > 0.5 ? (t?.crops?.high || 'High') : (t?.crops?.moderate || 'Moderate')],
                [t?.crops?.sunExposure || 'Sun exposure', t?.crops?.fullSun || 'Full sun'],
                [t?.crops?.soilPref || 'Soil pref.', field.soilType],
                [t?.crops?.maturity || 'Maturity', field.cropType === 'Olive' ? '5-8 yr' : field.cropType === 'Wheat' ? '90-120 d' : field.cropType === 'Tomato' ? '60-80 d' : '120-180 d'],
              ].map(([l, v], i) => (
                <div key={i} className="flex justify-between text-xs"><span className="text-gray-500">{l}</span><span className="font-medium text-gray-800">{v}</span></div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ═══════════ 3D TAB ═══════════ */}
      {activeTab === '3d' && (
        <div className="space-y-3">
          <div className="bg-white rounded-xl border border-gray-100 p-4">
            <h3 className="text-xs font-bold text-gray-800 mb-3 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-indigo-600" />{t?.crops?.field3dView || '3D Field Visualization'}
            </h3>
            <Field3DCanvas field={field} t={t} />
            <p className="text-[10px] text-gray-400 text-center mt-2 italic">{t?.crops?.field3dCaption || 'Isometric field view — showing crop arrangement, irrigation lines, and terrain'}</p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { label: 'NDVI', value: field.ndvi?.toFixed(2) || '—', color: 'green', icon: Sprout },
              { label: 'NDWI', value: field.ndwi?.toFixed(2) || '—', color: 'blue', icon: Droplets },
              { label: t?.crops?.area || 'Area', value: `${field.area} ha`, color: 'amber', icon: Maximize2 },
              { label: t?.crops?.status || 'Status', value: field.status, color: 'purple', icon: Eye },
            ].map((s, i) => (
              <div key={i} className={`bg-${s.color}-50 rounded-xl p-3 text-center`}>
                <s.icon className={`w-4 h-4 text-${s.color}-500 mx-auto mb-1`} />
                <p className={`text-lg font-bold text-${s.color}-700`}>{s.value}</p>
                <p className="text-[10px] text-gray-500">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
