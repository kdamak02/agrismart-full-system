import { useState, useCallback } from 'react';
import { Zap, RefreshCw, AlertCircle, CheckCircle2, Loader } from 'lucide-react';
import { generateFieldPatchFromNDVI, generatePatchFromCoordinates } from '../api/satelliteDataGenerator';
import { predictFromPatch } from '../api/mlPredictor';

/**
 * FieldPredictionEngine
 * 
 * Generates synthetic satellite data from field metadata and
 * dynamically predicts NDVI/NDWI/Soil patterns
 */
export default function FieldPredictionEngine({
  field,
  onPredictionComplete,
  onError,
  loading = false,
}) {
  const [predicting, setPredicting] = useState(false);
  const [status, setStatus] = useState(null); // 'predicting', 'success', 'error'
  const [statusMessage, setStatusMessage] = useState('');
  const [progress, setProgress] = useState(0);

  const predictField = useCallback(async () => {
    if (!field) {
      setStatusMessage('No field selected');
      setStatus('error');
      return;
    }

    setPredicting(true);
    setStatus('predicting');
    setStatusMessage(`Generating satellite data for ${field.name}...`);
    setProgress(20);

    try {
      // Generate synthetic satellite patch based on field metadata
      const patchData = generatePatchFromCoordinates(
        field.polygon?.[0]?.[0] || 35.5,  // latitude from polygon
        field.polygon?.[0]?.[1] || 10.5,  // longitude from polygon
        {
          ndvi: field.ndvi || 0.5,
          ndwi: field.ndwi || 0.4,
          cropType: field.cropType,
          soilType: field.soilType,
          irrigation: field.irrigation === true,
          healthStatus: field.healthStatus || 'good',
        },
        256
      );

      setProgress(45);
      setStatusMessage('Sending to U-Net model...');

      // Get prediction
      const prediction = await predictFromPatch(patchData, true);

      setProgress(80);
      setStatusMessage('Processing prediction...');

      if (prediction.model_name && prediction.channels) {
        setProgress(100);
        setStatusMessage(`✓ Prediction complete for ${field.name}!`);
        setStatus('success');

        if (onPredictionComplete) {
          onPredictionComplete({
            source: 'field',
            fieldId: field.id,
            fieldName: field.name,
            prediction,
            inputShape: prediction.input_shape,
            outputShape: prediction.output_shape,
            channels: prediction.channels,
            stats: {
              ndvi: prediction.ndvi_stats,
              ndwi: prediction.ndwi_stats,
              soil: prediction.soil_stats,
            },
            fieldMetadata: {
              cropType: field.cropType,
              soilType: field.soilType,
              coordinates: field.polygon?.[0] || [35.5, 10.5],
            },
          });
        }

        setTimeout(() => setStatus(null), 3000);
      }
    } catch (error) {
      setProgress(0);
      setStatusMessage(`Error: ${error.message}`);
      setStatus('error');
      if (onError) onError(error);
    } finally {
      setPredicting(false);
    }
  }, [field, onPredictionComplete, onError]);

  if (!field) {
    return (
      <div className="bg-white rounded-xl border border-gray-100 p-5 text-center text-gray-500">
        <p>Select a field from the map to generate predictions</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-gray-100 p-5 space-y-4">
      {/* Field Info */}
      <div className="flex items-start justify-between">
        <div>
          <h3 className="text-sm font-bold text-gray-900">{field.name}</h3>
          <div className="text-xs text-gray-500 mt-1 space-y-0.5">
            <p><strong>Crop:</strong> {field.cropType || '—'}</p>
            <p><strong>Soil:</strong> {field.soilType || '—'}</p>
            <p><strong>Area:</strong> {field.area} ha</p>
            {field.polygon && (
              <p><strong>Coords:</strong> {field.polygon[0][0].toFixed(4)}, {field.polygon[0][1].toFixed(4)}</p>
            )}
          </div>
        </div>

        {/* Current field NDVI/NDWI badges */}
        <div className="space-y-2">
          {field.ndvi !== undefined && (
            <div className="flex items-center gap-2 text-xs bg-green-50 px-2 py-1 rounded">
              <span className="font-semibold text-green-700">NDVI: {field.ndvi.toFixed(2)}</span>
            </div>
          )}
          {field.ndwi !== undefined && (
            <div className="flex items-center gap-2 text-xs bg-blue-50 px-2 py-1 rounded">
              <span className="font-semibold text-blue-700">NDWI: {field.ndwi.toFixed(2)}</span>
            </div>
          )}
        </div>
      </div>

      <div className="w-px h-px bg-gray-200" />

      {/* Prediction Button */}
      <button
        onClick={predictField}
        disabled={predicting || loading}
        className={`w-full py-3 px-4 rounded-lg font-medium text-sm transition flex items-center justify-center gap-2 ${
          predicting || loading
            ? 'bg-gray-100 text-gray-500 cursor-not-allowed'
            : 'bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200'
        }`}
      >
        {predicting ? (
          <>
            <Loader className="w-4 h-4 animate-spin" />
            Predicting...
          </>
        ) : (
          <>
            <Zap className="w-4 h-4" />
            Generate Prediction
          </>
        )}
      </button>

      {/* Progress Bar */}
      {status === 'predicting' && progress > 0 && (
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

      {/* Status Messages */}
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
      <div className="bg-gray-50 p-3 rounded-lg text-xs text-gray-600 space-y-1">
        <p>
          <strong>What happens:</strong> Satellite data is generated based on your field's crop type,
          soil composition, and current NDVI value.
        </p>
        <p>
          <strong>Output:</strong> U-Net model predicts NDVI, NDWI, and Soil Health maps (256×256 each).
        </p>
      </div>
    </div>
  );
}
