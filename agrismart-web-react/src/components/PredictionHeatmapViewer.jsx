import { useEffect, useRef, useMemo } from 'react';
import { extractChannel, calculateChannelStats } from '../api/mlPredictor';

/**
 * Channel color gradients
 */
function getChannelGradient(channelName) {
  const gradients = {
    ndvi: [
      { stop: 0, color: '#d73027' },   // red (stressed)
      { stop: 0.25, color: '#fc8d59' }, // orange
      { stop: 0.4, color: '#fee08b' },  // yellow
      { stop: 0.55, color: '#d9ef8b' }, // lime
      { stop: 0.7, color: '#66bd63' },  // green
      { stop: 1, color: '#1a9850' },    // deep green (healthy)
    ],
    ndwi: [
      { stop: 0, color: '#d9ac77' },    // tan (dry)
      { stop: 0.3, color: '#90cfd4' },  // light teal
      { stop: 0.5, color: '#48b4c8' },  // cyan
      { stop: 0.7, color: '#2882b8' },  // blue
      { stop: 1, color: '#1a5276' },    // deep blue (saturated)
    ],
    soil: [
      { stop: 0, color: '#8b4513' },    // saddle brown (poor)
      { stop: 0.3, color: '#cd853f' },  // peru
      { stop: 0.5, color: '#daa520' },  // goldenrod
      { stop: 0.7, color: '#90ee90' },  // light green
      { stop: 1, color: '#228b22' },    // forest green (excellent)
    ],
  };
  return gradients[channelName] || gradients.ndvi;
}

/**
 * Convert value (0-1) to color using gradient
 */
function valueToColor(value, gradient) {
  const clamped = Math.max(0, Math.min(1, value));
  
  for (let i = 0; i < gradient.length - 1; i++) {
    const stop1 = gradient[i];
    const stop2 = gradient[i + 1];
    
    if (clamped >= stop1.stop && clamped <= stop2.stop) {
      const range = stop2.stop - stop1.stop;
      const t = (clamped - stop1.stop) / range;
      
      // Parse hex to RGB
      const c1 = stop1.color.match(/\w\w/g).map(x => parseInt(x, 16));
      const c2 = stop2.color.match(/\w\w/g).map(x => parseInt(x, 16));
      
      const r = Math.round(c1[0] + (c2[0] - c1[0]) * t);
      const g = Math.round(c1[1] + (c2[1] - c1[1]) * t);
      const b = Math.round(c1[2] + (c2[2] - c1[2]) * t);
      
      return `rgb(${r},${g},${b})`;
    }
  }
  
  return gradient[gradient.length - 1].color;
}

/**
 * PredictionHeatmapViewer
 * 
 * Displays NDVI, NDWI, and Soil Health heatmaps from U-Net predictions
 */
export default function PredictionHeatmapViewer({
  prediction,
  selectedChannel = 'ndvi',
  onChannelChange,
}) {
  const canvasRef = useRef(null);
  const statsCanvasRef = useRef(null);
  
  const CANVAS_SIZE = 512; // Upscale 256×256 to 512×512 for better visibility
  const PATCH_SIZE = 256;
  const CELL_SIZE = CANVAS_SIZE / PATCH_SIZE;

  // Extract and render heatmap
  useEffect(() => {
    if (!prediction?.prediction || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    
    // Get channel data
    const channelIndex = { ndvi: 0, ndwi: 1, soil: 2 }[selectedChannel] || 0;
    const channel = extractChannel(prediction.prediction, channelIndex, PATCH_SIZE, PATCH_SIZE);
    const gradient = getChannelGradient(selectedChannel);

    // Clear and render
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    for (let y = 0; y < PATCH_SIZE; y++) {
      for (let x = 0; x < PATCH_SIZE; x++) {
        const value = channel[y][x];
        const color = valueToColor(value, gradient);

        ctx.fillStyle = color;
        ctx.fillRect(
          x * CELL_SIZE,
          y * CELL_SIZE,
          CELL_SIZE,
          CELL_SIZE
        );
      }
    }

    // Draw grid
    ctx.strokeStyle = 'rgba(0,0,0,0.05)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= PATCH_SIZE; i += 32) {
      const pos = i * CELL_SIZE;
      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, CANVAS_SIZE);
      ctx.stroke();
      
      ctx.beginPath();
      ctx.moveTo(0, pos);
      ctx.lineTo(CANVAS_SIZE, pos);
      ctx.stroke();
    }
  }, [prediction, selectedChannel]);

  // Render stats bar chart
  useEffect(() => {
    if (!prediction || !statsCanvasRef.current) return;

    const stats = {
      ndvi: prediction.ndvi_stats,
      ndwi: prediction.ndwi_stats,
      soil: prediction.soil_stats,
    };

    const canvas = statsCanvasRef.current;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const padding = 10;

    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, w, h);

    const channels = ['ndvi', 'ndwi', 'soil'];
    const barWidth = (w - padding * 2) / (channels.length * 4);
    const maxValue = 1;

    let x = padding;
    const y = h - padding - 20;

    channels.forEach((ch, idx) => {
      const stat = stats[ch];
      
      // Min bar
      ctx.fillStyle = '#e5e7eb';
      ctx.fillRect(x, y - (stat.min / maxValue * (h - padding * 2)), barWidth, (stat.min / maxValue * (h - padding * 2)));
      x += barWidth;

      // Mean bar
      ctx.fillStyle = getChannelGradient(ch)[Math.floor(getChannelGradient(ch).length / 2)].color;
      ctx.fillRect(x, y - (stat.mean / maxValue * (h - padding * 2)), barWidth, (stat.mean / maxValue * (h - padding * 2)));
      x += barWidth;

      // Max bar
      ctx.fillStyle = getChannelGradient(ch)[getChannelGradient(ch).length - 1].color;
      ctx.fillRect(x, y - (stat.max / maxValue * (h - padding * 2)), barWidth, (stat.max / maxValue * (h - padding * 2)));
      x += barWidth;

      // Spacing
      x += barWidth;
    });

    // Labels
    ctx.fillStyle = '#666';
    ctx.font = '10px system-ui';
    ctx.textAlign = 'center';
    x = padding;
    channels.forEach((ch) => {
      ctx.fillText(ch.toUpperCase(), x + barWidth * 1.5, h - 5);
      x += barWidth * 4;
    });
  }, [prediction]);

  if (!prediction?.prediction) {
    return (
      <div className="text-center py-8 text-gray-500">
        <p>No prediction data. Generate a patch above.</p>
      </div>
    );
  }

  const stats = {
    ndvi: prediction.ndvi_stats,
    ndwi: prediction.ndwi_stats,
    soil: prediction.soil_stats,
  };

  const currentStats = stats[selectedChannel];

  return (
    <div className="bg-white rounded-xl border border-gray-100 p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-gray-900">Prediction Heatmap</h3>
        <span className="px-2.5 py-1 bg-green-50 text-green-700 text-[10px] font-semibold rounded-full">
          {prediction.model_name}
        </span>
      </div>

      {/* Channel selector */}
      <div className="grid grid-cols-3 gap-2">
        {['ndvi', 'ndwi', 'soil'].map((ch) => (
          <button
            key={ch}
            onClick={() => onChannelChange?.(ch)}
            className={`py-2 px-3 rounded-lg text-xs font-medium border transition ${
              selectedChannel === ch
                ? 'bg-green-50 text-green-700 border-green-200'
                : 'bg-gray-50 text-gray-500 border-gray-200 hover:border-gray-300'
            }`}
          >
            {ch.toUpperCase()}
            <span className="block text-[10px] mt-0.5 font-normal opacity-70">
              {currentStats && selectedChannel === ch
                ? `${currentStats.mean.toFixed(3)}`
                : `${stats[ch].mean.toFixed(3)}`}
            </span>
          </button>
        ))}
      </div>

      {/* Heatmap canvas */}
      <div className="flex justify-center bg-gray-50 rounded-lg p-4">
        <canvas
          ref={canvasRef}
          width={CANVAS_SIZE}
          height={CANVAS_SIZE}
          className="border border-gray-200 rounded"
        />
      </div>

      {/* Stats display */}
      <div className="grid grid-cols-3 gap-2 text-center text-xs">
        <div className="bg-gray-50 rounded-lg p-2">
          <p className="text-gray-500 font-medium">Min</p>
          <p className="text-lg font-bold text-gray-900">
            {currentStats.min.toFixed(4)}
          </p>
        </div>
        <div className="bg-green-50 rounded-lg p-2">
          <p className="text-green-600 font-medium">Mean</p>
          <p className="text-lg font-bold text-green-700">
            {currentStats.mean.toFixed(4)}
          </p>
        </div>
        <div className="bg-blue-50 rounded-lg p-2">
          <p className="text-blue-600 font-medium">Max</p>
          <p className="text-lg font-bold text-blue-700">
            {currentStats.max.toFixed(4)}
          </p>
        </div>
      </div>

      {/* Channel comparison */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-gray-700">Channel Comparison</p>
        <canvas ref={statsCanvasRef} width="100%" height="60" className="border border-gray-100 rounded" />
      </div>

      {/* Model info */}
      <div className="grid grid-cols-2 gap-2 text-xs bg-gray-50 p-3 rounded-lg">
        <div>
          <p className="text-gray-500">Input</p>
          <p className="font-mono text-gray-900">{prediction.input_shape?.join('×')}</p>
        </div>
        <div>
          <p className="text-gray-500">Output</p>
          <p className="font-mono text-gray-900">{prediction.output_shape?.join('×')}</p>
        </div>
      </div>
    </div>
  );
}
