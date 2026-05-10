import { useRef, useEffect, useCallback, useMemo } from 'react';

/* ─── Color interpolation helpers ─────────────────────────── */
function lerpColor(a, b, t) {
  const parse = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  const [r1, g1, b1] = parse(a);
  const [r2, g2, b2] = parse(b);
  const ch = (v) => Math.round(v).toString(16).padStart(2, '0');
  return `#${ch(r1 + (r2 - r1) * t)}${ch(g1 + (g2 - g1) * t)}${ch(b1 + (b2 - b1) * t)}`;
}

function ndviGradient(v) {
  const stops = [
    { t: 0.0, c: '#d73027' },   // red — stressed
    { t: 0.25, c: '#fc8d59' },  // orange
    { t: 0.4, c: '#fee08b' },   // yellow
    { t: 0.55, c: '#d9ef8b' },  // lime
    { t: 0.7, c: '#66bd63' },   // green
    { t: 1.0, c: '#1a9850' },   // deep green — very healthy
  ];
  const clamped = Math.max(0, Math.min(1, v));
  for (let i = 0; i < stops.length - 1; i++) {
    if (clamped <= stops[i + 1].t) {
      const localT = (clamped - stops[i].t) / (stops[i + 1].t - stops[i].t);
      return lerpColor(stops[i].c, stops[i + 1].c, localT);
    }
  }
  return stops[stops.length - 1].c;
}

function ndwiGradient(v) {
  const stops = [
    { t: 0.0, c: '#d9ac77' },   // dry tan
    { t: 0.3, c: '#90cfd4' },   // light teal
    { t: 0.5, c: '#48b4c8' },   // cyan
    { t: 0.7, c: '#2882b8' },   // blue
    { t: 1.0, c: '#1a5276' },   // deep blue — saturated
  ];
  const clamped = Math.max(0, Math.min(1, v));
  for (let i = 0; i < stops.length - 1; i++) {
    if (clamped <= stops[i + 1].t) {
      const localT = (clamped - stops[i].t) / (stops[i + 1].t - stops[i].t);
      return lerpColor(stops[i].c, stops[i + 1].c, localT);
    }
  }
  return stops[stops.length - 1].c;
}

function soilGradient(v) {
  const stops = [
    { t: 0.0, c: '#8b4513' },
    { t: 0.3, c: '#c47a3f' },
    { t: 0.5, c: '#d9a94a' },
    { t: 0.7, c: '#7fbf7f' },
    { t: 1.0, c: '#228b22' },
  ];
  const clamped = Math.max(0, Math.min(1, v));
  for (let i = 0; i < stops.length - 1; i++) {
    if (clamped <= stops[i + 1].t) {
      const localT = (clamped - stops[i].t) / (stops[i + 1].t - stops[i].t);
      return lerpColor(stops[i].c, stops[i + 1].c, localT);
    }
  }
  return stops[stops.length - 1].c;
}

function riskGradient(v) {
  const stops = [
    { t: 0.0, c: '#22c55e' },
    { t: 0.4, c: '#facc15' },
    { t: 0.7, c: '#fb923c' },
    { t: 1.0, c: '#dc2626' },
  ];
  const clamped = Math.max(0, Math.min(1, v));
  for (let i = 0; i < stops.length - 1; i++) {
    if (clamped <= stops[i + 1].t) {
      const localT = (clamped - stops[i].t) / (stops[i + 1].t - stops[i].t);
      return lerpColor(stops[i].c, stops[i + 1].c, localT);
    }
  }
  return stops[stops.length - 1].c;
}

function deriveRiskValue(ndvi, ndwi, soil) {
  const safeNdvi = Math.max(0, Math.min(1, ndvi ?? 0.5));
  const safeNdwi = Math.max(0, Math.min(1, ndwi ?? 0.5));
  const safeSoil = Math.max(0, Math.min(1, soil ?? 0.5));
  return Math.max(0, Math.min(1, (1 - safeNdvi) * 0.5 + (1 - safeNdwi) * 0.2 + (1 - safeSoil) * 0.3));
}

/* ─── Point-in-polygon test (ray casting) ─────────────────── */
function pointInPolygon(px, py, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0], yi = polygon[i][1];
    const xj = polygon[j][0], yj = polygon[j][1];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function createUniformGrid(baseValue, resolution) {
  const value = Math.max(0, Math.min(1, baseValue));
  return Array.from({ length: resolution }, () => Array.from({ length: resolution }, () => value));
}

/* ─── The Component ───────────────────────────────────────── */
export default function FieldHeatmap({ field, mode = 'ndvi', predictions, isLoading, t }) {
  const canvasRef = useRef(null);
  const RESOLUTION = 64; // grid cells — higher = smoother
  const PADDING = 16;

  // Use predictions if available, else fallback to field data
  const baseValue = predictions
    ? (
      mode === 'ndvi' ? predictions.ndvi_stats?.mean ?? 0.5
        : mode === 'ndwi' ? predictions.ndwi_stats?.mean ?? 0.5
        : mode === 'soil' ? predictions.soil_stats?.mean ?? 0.5
        : deriveRiskValue(predictions.ndvi_stats?.mean, predictions.ndwi_stats?.mean, predictions.soil_stats?.mean)
    )
    : (
      mode === 'ndvi' ? (field.ndvi ?? 0.5)
        : mode === 'ndwi' ? (field.ndwi ?? 0.5)
        : mode === 'soil' ? 0.5
        : deriveRiskValue(field.ndvi ?? 0.5, field.ndwi ?? 0.5, 0.5)
    );

  const colorFn =
    mode === 'ndvi' ? ndviGradient
      : mode === 'ndwi' ? ndwiGradient
      : mode === 'soil' ? soilGradient
      : riskGradient;

  // Stable grid per field+mode
  const grid = useMemo(() => {
    // If predictions available, use actual prediction data
    if (predictions?.prediction) {
      const predArray = predictions.prediction;
      const channelIndex = mode === 'ndvi' ? 0 : mode === 'ndwi' ? 1 : 2;
      
      // Determine actual dimensions of prediction array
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
      
      
      const stepH = actualH / RESOLUTION;
      const stepW = actualW / RESOLUTION;
      
      const grid = [];
      for (let gy = 0; gy < RESOLUTION; gy++) {
        grid[gy] = [];
        for (let gx = 0; gx < RESOLUTION; gx++) {
          const srcY = Math.floor(gy * stepH);
          const srcX = Math.floor(gx * stepW);
          
          let value;
          if (mode === 'risk') {
            let ndviVal;
            let ndwiVal;
            let soilVal;
            if (Array.isArray(predArray[0]?.[0]?.[0])) {
              ndviVal = predArray[0]?.[srcY]?.[srcX]?.[0];
              ndwiVal = predArray[0]?.[srcY]?.[srcX]?.[1];
              soilVal = predArray[0]?.[srcY]?.[srcX]?.[2];
            } else {
              ndviVal = predArray[srcY]?.[srcX]?.[0];
              ndwiVal = predArray[srcY]?.[srcX]?.[1];
              soilVal = predArray[srcY]?.[srcX]?.[2];
            }
            value = deriveRiskValue(ndviVal, ndwiVal, soilVal);
          } else if (Array.isArray(predArray[0]?.[0]?.[0])) {
            value = predArray[0]?.[srcY]?.[srcX]?.[channelIndex];
          } else {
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
    // Fallback: show live metric as a uniform map instead of static/random hotspots
    return createUniformGrid(baseValue, RESOLUTION);
  }, [field.id, mode, baseValue, predictions]);

  // Normalize polygon to canvas coordinates
  const normalizePolygon = useCallback(
    (polygon, w, h) => {
      if (!polygon?.length) return [];
      const lats = polygon.map((p) => p[0]);
      const lngs = polygon.map((p) => p[1]);
      const minLat = Math.min(...lats), maxLat = Math.max(...lats);
      const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
      const rangeLat = maxLat - minLat || 1;
      const rangeLng = maxLng - minLng || 1;
      const drawW = w - PADDING * 2;
      const drawH = h - PADDING * 2;
      const scale = Math.min(drawW / rangeLng, drawH / rangeLat);
      const ofsX = PADDING + (drawW - rangeLng * scale) / 2;
      const ofsY = PADDING + (drawH - rangeLat * scale) / 2;

      return polygon.map((p) => [
        ofsX + (p[1] - minLng) * scale,
        ofsY + (maxLat - p[0]) * scale, // flip Y
      ]);
    },
    [PADDING],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !field.polygon?.length) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    // Clear
    ctx.clearRect(0, 0, w, h);

    const poly = normalizePolygon(field.polygon, w, h);
    if (!poly.length) return;

    // Bounding box of normalized polygon
    const xs = poly.map((p) => p[0]);
    const ys = poly.map((p) => p[1]);
    const bx0 = Math.floor(Math.min(...xs));
    const by0 = Math.floor(Math.min(...ys));
    const bx1 = Math.ceil(Math.max(...xs));
    const by1 = Math.ceil(Math.max(...ys));
    const bw = bx1 - bx0;
    const bh = by1 - by0;

    // Draw heat cells (only inside polygon)
    const cellW = bw / RESOLUTION;
    const cellH = bh / RESOLUTION;

    for (let gy = 0; gy < RESOLUTION; gy++) {
      for (let gx = 0; gx < RESOLUTION; gx++) {
        const cx = bx0 + (gx + 0.5) * cellW;
        const cy = by0 + (gy + 0.5) * cellH;
        if (!pointInPolygon(cx, cy, poly)) continue;

        const value = grid[gy][gx];
        ctx.fillStyle = colorFn(value);
        ctx.fillRect(bx0 + gx * cellW, by0 + gy * cellH, cellW + 0.5, cellH + 0.5);
      }
    }

    // Clip: erase everything outside polygon
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.beginPath();
    poly.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Draw polygon border
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    poly.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
    ctx.closePath();
    ctx.stroke();

    // Shadow for depth
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = 'rgba(0,0,0,0.15)';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    poly.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    // Re-draw crisp white border on top
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    poly.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
    ctx.closePath();
    ctx.stroke();

    // Corner labels: min / max values on the heatmap
    let minV = 1, maxV = 0;
    for (let gy = 0; gy < RESOLUTION; gy++) {
      for (let gx = 0; gx < RESOLUTION; gx++) {
        const cx = bx0 + (gx + 0.5) * cellW;
        const cy = by0 + (gy + 0.5) * cellH;
        if (!pointInPolygon(cx, cy, poly)) continue;
        if (grid[gy][gx] < minV) minV = grid[gy][gx];
        if (grid[gy][gx] > maxV) maxV = grid[gy][gx];
      }
    }

    // Draw min/max badges on the heatmap
    const badges = [
      { label: `▼ ${minV.toFixed(2)}`, color: colorFn(minV), x: bx0 + 6, y: by1 - 6 },
      { label: `▲ ${maxV.toFixed(2)}`, color: colorFn(maxV), x: bx1 - 6, y: by0 + 16 },
    ];
    ctx.font = '600 9px Inter, system-ui, sans-serif';
    badges.forEach((b) => {
      const tw = ctx.measureText(b.label).width;
      const px = b === badges[1] ? b.x - tw - 8 : b.x;
      // Background pill
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      const rx = px - 2, ry = b.y - 10, rw = tw + 8, rh = 14, r = 4;
      ctx.moveTo(rx + r, ry);
      ctx.arcTo(rx + rw, ry, rx + rw, ry + rh, r);
      ctx.arcTo(rx + rw, ry + rh, rx, ry + rh, r);
      ctx.arcTo(rx, ry + rh, rx, ry, r);
      ctx.arcTo(rx, ry, rx + rw, ry, r);
      ctx.closePath();
      ctx.fill();
      // Text
      ctx.fillStyle = '#334155';
      ctx.fillText(b.label, px + 2, b.y);
    });
  }, [field, mode, grid, colorFn, normalizePolygon]);

  const gradientLabel =
    mode === 'ndvi'
      ? { low: t?.crops?.lowHealth || 'Low health', high: t?.crops?.highHealth || 'High health', center: 'NDVI' }
      : mode === 'ndwi'
        ? { low: t?.crops?.lowWater || 'Dry', high: t?.crops?.highWater || 'Wet', center: 'NDWI' }
        : mode === 'soil'
          ? { low: t?.crops?.poorSoil || 'Poor soil', high: t?.crops?.richSoil || 'Rich soil', center: 'SOIL' }
          : { low: t?.crops?.lowRisk || 'Low risk', high: t?.crops?.highRisk || 'High risk', center: 'RISK' };

  const gradientCSS =
    mode === 'ndvi'
      ? 'linear-gradient(to right, #d73027, #fc8d59, #fee08b, #d9ef8b, #66bd63, #1a9850)'
      : mode === 'ndwi'
        ? 'linear-gradient(to right, #d9ac77, #90cfd4, #48b4c8, #2882b8, #1a5276)'
        : mode === 'soil'
          ? 'linear-gradient(to right, #8b4513, #c47a3f, #d9a94a, #7fbf7f, #228b22)'
          : 'linear-gradient(to right, #22c55e, #facc15, #fb923c, #dc2626)';

  return (
    <div className="space-y-2 relative">
      <div className="relative">
        <canvas
          ref={canvasRef}
          className="w-full rounded-lg"
          style={{ height: 180, background: '#f8fafc' }}
        />
        {/* Loading overlay */}
        {isLoading && (
          <div className="absolute inset-0 bg-white/50 rounded-lg backdrop-blur-sm flex items-center justify-center">
            <div className="flex flex-col items-center gap-2">
              <div className="w-6 h-6 border-3 border-green-200 border-t-green-600 rounded-full animate-spin" />
              <p className="text-xs text-gray-600 font-medium">Fetching predictions...</p>
            </div>
          </div>
        )}
      </div>
      {/* Gradient bar */}
      <div className="px-1">
        <div className="h-2 rounded-full" style={{ background: gradientCSS }} />
        <div className="flex justify-between mt-0.5">
          <span className="text-[9px] text-gray-400">{gradientLabel.low}</span>
          <span className="text-[9px] text-gray-500 font-medium">
            {gradientLabel.center}
          </span>
          <span className="text-[9px] text-gray-400">{gradientLabel.high}</span>
        </div>
      </div>
    </div>
  );
}
