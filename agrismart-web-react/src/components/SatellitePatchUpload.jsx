import { useState, useRef } from 'react';
import { Upload, Zap, AlertCircle, CheckCircle2 } from 'lucide-react';
import { predictFromPatch, generateRandomSatellitePatch } from '../api/mlPredictor';

/**
 * SatellitePatchUpload
 * 
 * Allows users to:
 * - Upload raw satellite patch data (256x256x5 JSON array)
 * - Upload .npy file (binary Sentinel-2 data)
 * - Generate demo patch with random data
 * - Test with mock data
 */
export default function SatellitePatchUpload({
  onPredictionComplete,
  onError,
  loading = false,
}) {
  const [uploadMode, setUploadMode] = useState('demo'); // 'demo', 'json', 'npy'
  const [status, setStatus] = useState(null); // null, 'uploading', 'success', 'error'
  const [statusMessage, setStatusMessage] = useState('');
  const fileInputRef = useRef(null);
  const [progress, setProgress] = useState(0);

  const handleDemoPredict = async () => {
    setStatus('uploading');
    setStatusMessage('Generating demo patch...');
    setProgress(25);

    try {
      // Generate random satellite patch
      const demoData = generateRandomSatellitePatch(256);
      
      setProgress(50);
      setStatusMessage('Sending to U-Net model...');

      // Send to API
      const prediction = await predictFromPatch(demoData, true);

      setProgress(75);
      setStatusMessage('Processing prediction...');

      // Validate response
      if (prediction.model_name && prediction.channels) {
        setProgress(100);
        setStatusMessage('✓ Prediction complete!');
        setStatus('success');

        // Callback with results
        if (onPredictionComplete) {
          onPredictionComplete({
            source: 'demo',
            prediction,
            inputShape: prediction.input_shape,
            outputShape: prediction.output_shape,
            channels: prediction.channels,
            stats: {
              ndvi: prediction.ndvi_stats,
              ndwi: prediction.ndwi_stats,
              soil: prediction.soil_stats,
            },
          });
        }

        // Clear status after 2s
        setTimeout(() => setStatus(null), 2000);
      }
    } catch (error) {
      setProgress(0);
      setStatusMessage(`Error: ${error.message}`);
      setStatus('error');
      if (onError) onError(error);
    }
  };

  const handleJsonUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setStatus('uploading');
    setStatusMessage(`Reading ${file.name}...`);
    setProgress(25);

    try {
      const text = await file.text();
      const data = JSON.parse(text);

      // Validate shape
      let flatData = Array.isArray(data) ? data : data.patch || data.data || [];
      if (flatData.length !== 256 * 256 * 5) {
        throw new Error(
          `Invalid patch shape: expected ${256 * 256 * 5} values, got ${flatData.length}`
        );
      }

      setProgress(50);
      setStatusMessage('Sending to U-Net model...');

      const prediction = await predictFromPatch(flatData, true);

      setProgress(75);
      setStatusMessage('Processing results...');

      if (prediction.model_name && prediction.channels) {
        setProgress(100);
        setStatusMessage('✓ Prediction complete!');
        setStatus('success');

        if (onPredictionComplete) {
          onPredictionComplete({
            source: 'json',
            fileName: file.name,
            prediction,
            inputShape: prediction.input_shape,
            outputShape: prediction.output_shape,
            channels: prediction.channels,
            stats: {
              ndvi: prediction.ndvi_stats,
              ndwi: prediction.ndwi_stats,
              soil: prediction.soil_stats,
            },
          });
        }

        setTimeout(() => setStatus(null), 2000);
      }
    } catch (error) {
      setProgress(0);
      setStatusMessage(`Error: ${error.message}`);
      setStatus('error');
      if (onError) onError(error);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-gray-100 p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-gray-900">Satellite Patch Prediction</h3>
        <span className="px-2.5 py-1 bg-blue-50 text-blue-700 text-[10px] font-semibold rounded-full">
          U-Net Model
        </span>
      </div>

      {/* Mode selector */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { key: 'demo', label: 'Demo', icon: '✨', color: 'blue' },
          { key: 'json', label: 'JSON', icon: '📄', color: 'green' },
          { key: 'npy', label: 'NPY File', icon: '📦', color: 'purple' },
        ].map(({ key, label, icon, color }) => (
          <button
            key={key}
            onClick={() => setUploadMode(key)}
            disabled={loading || status === 'uploading'}
            className={`py-2 rounded-lg text-xs font-medium border transition ${
              uploadMode === key
                ? `bg-${color}-50 text-${color}-700 border-${color}-200`
                : 'bg-gray-50 text-gray-500 border-gray-200 hover:border-gray-300'
            } ${loading || status === 'uploading' ? 'opacity-50 cursor-not-allowed' : ''}`}
          >
            <span className="mr-1">{icon}</span>
            {label}
          </button>
        ))}
      </div>

      {/* Upload area */}
      <div>
        {uploadMode === 'demo' && (
          <button
            onClick={handleDemoPredict}
            disabled={loading || status === 'uploading'}
            className="w-full py-3 px-4 bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 rounded-lg font-medium text-sm transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            <Zap className="w-4 h-4" />
            Generate & Predict
          </button>
        )}

        {uploadMode === 'json' && (
          <div
            onClick={() => fileInputRef.current?.click()}
            className="relative border-2 border-dashed border-gray-300 rounded-lg p-6 text-center cursor-pointer hover:border-green-400 transition"
          >
            <input
              type="file"
              ref={fileInputRef}
              accept=".json"
              onChange={handleJsonUpload}
              disabled={loading || status === 'uploading'}
              className="hidden"
            />
            <Upload className="w-6 h-6 mx-auto text-gray-400 mb-2" />
            <p className="text-sm font-medium text-gray-700">
              {fileInputRef.current?.files?.length
                ? fileInputRef.current.files[0].name
                : 'Click to select JSON file'}
            </p>
            <p className="text-xs text-gray-500 mt-1">
              Format: [256×256×5] flat array or {"{"} patch, data {"}"}
            </p>
          </div>
        )}

        {uploadMode === 'npy' && (
          <div className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center bg-gray-50">
            <Upload className="w-6 h-6 mx-auto text-gray-400 mb-2" />
            <p className="text-sm font-medium text-gray-700">NPY file upload coming soon</p>
            <p className="text-xs text-gray-500 mt-1">
              Use FastAPI /predict/npy endpoint directly
            </p>
          </div>
        )}
      </div>

      {/* Progress bar */}
      {status === 'uploading' && progress > 0 && (
        <div className="space-y-2">
          <div className="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-500 rounded-full transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="text-xs text-gray-500 text-center">{statusMessage}</p>
        </div>
      )}

      {/* Status messages */}
      {status === 'success' && (
        <div className="flex items-center gap-2 p-3 bg-green-50 rounded-lg">
          <CheckCircle2 className="w-4 h-4 text-green-600 flex-shrink-0" />
          <p className="text-xs text-green-700 font-medium">{statusMessage}</p>
        </div>
      )}

      {status === 'error' && (
        <div className="flex items-center gap-2 p-3 bg-red-50 rounded-lg">
          <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
          <p className="text-xs text-red-700 font-medium">{statusMessage}</p>
        </div>
      )}

      {/* Info */}
      <p className="text-xs text-gray-500 bg-gray-50 p-3 rounded-lg">
        Input: 256×256 Sentinel-2 patch (5 bands) → Output: 3 channel prediction (NDVI, NDWI, Soil)
      </p>
    </div>
  );
}
