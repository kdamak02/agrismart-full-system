import { useState, useCallback, useRef } from 'react';
import { MapContainer, TileLayer, Polygon, Popup, useMap, useMapEvent } from 'react-leaflet';
import { Plus, X, Check, AlertCircle, Loader } from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { API_BASE_URL } from '../api/config';

// Crop types
const CROP_TYPES = ['Wheat', 'Corn', 'Rice', 'Tomatoes', 'Potatoes', 'Lettuce', 'Carrots', 'Soybeans', 'Barley', 'Sunflower', 'Cotton'];
const SOIL_TYPES = ['Sableux', 'Limoneux', 'Argileux', 'Loamy', 'Peaty'];

/**
 * Field Creation Tool
 * Allows farmers to draw polygons on the map and create new fields
 */
export default function FieldCreationDrawer({ farmId, onFieldCreated, t }) {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState([]); // Drawing coordinates
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  
  // Form fields
  const [fieldName, setFieldName] = useState('');
  const [cropType, setCropType] = useState('Wheat');
  const [soilType, setSoilType] = useState('Sableux');
  const [area, setArea] = useState('');
  const [status, setStatus] = useState('ACTIVE');

  // Drawing state
  const mapRef = useRef(null);
  const DrawingComponent = useCallback(() => {
    const map = useMap();
    mapRef.current = map;

    useMapEvent('click', (e) => {
      if (isOpen && !loading) {
        setCoords([...coords, [e.latlng.lat, e.latlng.lng]]);
      }
    });

    return null;
  }, [coords, isOpen, loading]);

  // Calculate field area from polygon (rough approximation in hectares)
  const calculateArea = useCallback((polygon) => {
    if (polygon.length < 3) return 0;
    const lats = polygon.map(p => p[0]);
    const lons = polygon.map(p => p[1]);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLon = Math.min(...lons);
    const maxLon = Math.max(...lons);
    
    const latDiff = maxLat - minLat;
    const lonDiff = maxLon - minLon;
    
    // Rough calculation: degree ≈ 111km
    const kmLat = latDiff * 111;
    const kmLon = lonDiff * 111 * Math.cos((minLat + maxLat) / 2 * Math.PI / 180);
    const areaKm = kmLat * kmLon;
    return (areaKm * 100).toFixed(2); // Convert to hectares
  }, []);

  // Handle create field
  const handleCreateField = async (e) => {
    e.preventDefault();
    
    if (coords.length < 3) {
      setError('Draw at least 3 points to create a field polygon');
      return;
    }

    if (!fieldName.trim()) {
      setError('Field name is required');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const calculatedArea = calculateArea(coords);
      
      const response = await fetch(`${API_BASE_URL}/api/farms/${farmId}/fields`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('agrismart_token')}`,
        },
        body: JSON.stringify({
          name: fieldName,
          cropType,
          soilType,
          area: parseFloat(calculatedArea),
          status,
          polygon: coords,
          ndvi: 0.5,
          ndwi: 0.3,
          color: '#22c55e',
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to create field');
      }

      const newField = await response.json();
      console.log('[Field Creation] New field created:', newField);

      // Reset form
      setCoords([]);
      setFieldName('');
      setCropType('Wheat');
      setSoilType('Sableux');
      setArea('');
      setStatus('ACTIVE');
      setIsOpen(false);

      // Callback to refresh field list
      onFieldCreated?.(newField);
    } catch (err) {
      setError(err.message || 'Error creating field');
      console.error('Field creation error:', err);
    } finally {
      setLoading(false);
    }
  };

  // Handle reset drawing
  const handleResetDrawing = () => {
    setCoords([]);
    setError(null);
  };

  // Undo last point
  const handleUndoPoint = () => {
    if (coords.length > 0) {
      setCoords(coords.slice(0, -1));
    }
  };

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="fixed bottom-6 right-6 bg-green-600 hover:bg-green-700 text-white rounded-full p-4 shadow-lg transition-all z-50 flex items-center gap-2"
        title={t?.crops?.createField || 'Create new field'}
      >
        <Plus className="w-6 h-6" />
        <span className="hidden sm:inline text-sm font-semibold">{t?.crops?.createField || 'New Field'}</span>
      </button>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-40 flex items-center justify-center overflow-auto">
      <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full mx-4 my-4 max-h-[90vh] overflow-auto">
        {/* Header */}
        <div className="bg-gradient-to-r from-green-600 to-green-700 text-white p-6 flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold">{t?.crops?.createNewField || 'Create New Field'}</h2>
            <p className="text-sm text-green-100 mt-1">{t?.crops?.drawPolygonOnMap || 'Draw a polygon on the map to define your field'}</p>
          </div>
          <button
            onClick={() => setIsOpen(false)}
            disabled={loading}
            className="p-2 hover:bg-green-700 rounded-lg transition disabled:opacity-50"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {/* Map for drawing */}
          <div className="border-2 border-gray-300 rounded-lg overflow-hidden h-64">
            <MapContainer
              center={[35.5, 10.5]}
              zoom={13}
              style={{ height: '100%', width: '100%' }}
            >
              <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" />
              <DrawingComponent />
              
              {/* Display drawn polygon */}
              {coords.length > 0 && (
                <>
                  {coords.length >= 3 && (
                    <Polygon positions={coords} color="green" weight={2} fillColor="green" fillOpacity={0.3} />
                  )}
                  {/* Show points */}
                  {coords.map((coord, idx) => (
                    <Polygon
                      key={idx}
                      positions={[[coord[0] - 0.0005, coord[1] - 0.0005], [coord[0] + 0.0005, coord[1] - 0.0005], 
                                  [coord[0] + 0.0005, coord[1] + 0.0005], [coord[0] - 0.0005, coord[1] + 0.0005]]}
                      color="green"
                      fillColor="white"
                      fillOpacity={1}
                      weight={1}
                    >
                      <Popup>{`Point ${idx + 1}`}</Popup>
                    </Polygon>
                  ))}
                </>
              )}
            </MapContainer>
          </div>

          {/* Drawing info */}
          {coords.length > 0 && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 space-y-2">
              <p className="text-sm text-blue-800 font-semibold">
                {t?.crops?.pointsDrawn || 'Points drawn'}: <span className="text-lg">{coords.length}</span>
              </p>
              <div className="flex gap-2">
                <button
                  onClick={handleUndoPoint}
                  className="text-xs px-3 py-1 bg-blue-200 hover:bg-blue-300 text-blue-800 rounded transition"
                >
                  {t?.crops?.undoLastPoint || 'Undo point'}
                </button>
                <button
                  onClick={handleResetDrawing}
                  className="text-xs px-3 py-1 bg-red-200 hover:bg-red-300 text-red-800 rounded transition"
                >
                  {t?.crops?.clearDrawing || 'Clear drawing'}
                </button>
              </div>
              <p className="text-xs text-blue-600 italic">
                {coords.length < 3 ? t?.crops?.drawAtLeast3Points || 'Draw at least 3 points to complete the polygon' : '✓ Polygon ready to create'}
              </p>
            </div>
          )}

          {/* Error message */}
          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex gap-3">
              <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-red-700">{t?.crops?.error || 'Error'}</p>
                <p className="text-sm text-red-600">{error}</p>
              </div>
            </div>
          )}

          {/* Field details form */}
          <form onSubmit={handleCreateField} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              {/* Field name */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  {t?.crops?.fieldName || 'Field Name'} *
                </label>
                <input
                  type="text"
                  value={fieldName}
                  onChange={(e) => setFieldName(e.target.value)}
                  placeholder="e.g., North Field"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                  disabled={loading}
                />
              </div>

              {/* Crop type */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  {t?.crops?.cropType || 'Crop Type'} *
                </label>
                <select
                  value={cropType}
                  onChange={(e) => setCropType(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                  disabled={loading}
                >
                  {CROP_TYPES.map(crop => (
                    <option key={crop} value={crop}>{crop}</option>
                  ))}
                </select>
              </div>

              {/* Soil type */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  {t?.crops?.soilType || 'Soil Type'} *
                </label>
                <select
                  value={soilType}
                  onChange={(e) => setSoilType(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                  disabled={loading}
                >
                  {SOIL_TYPES.map(soil => (
                    <option key={soil} value={soil}>{soil}</option>
                  ))}
                </select>
              </div>

              {/* Status */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  {t?.crops?.status || 'Status'} *
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                  disabled={loading}
                >
                  <option value="ACTIVE">{t?.crops?.activeField || 'Active'}</option>
                  <option value="FALLOW">{t?.crops?.fallowField || 'Fallow'}</option>
                  <option value="PREPARING">{t?.crops?.preparingField || 'Preparing'}</option>
                  <option value="HARVESTED">{t?.crops?.harvestedField || 'Harvested'}</option>
                </select>
              </div>
            </div>

            {/* Calculated area preview */}
            {coords.length >= 3 && (
              <div className="bg-green-50 border border-green-200 rounded-lg p-3">
                <p className="text-sm">
                  <span className="font-semibold text-green-700">{t?.crops?.estimatedArea || 'Estimated Area'}:</span>
                  <span className="ml-2 text-lg font-bold text-green-800">{calculateArea(coords)} ha</span>
                </p>
                <p className="text-xs text-green-600 mt-1">{t?.crops?.areaCalculatedFromPolygon || 'Calculated from polygon shape and coordinates'}</p>
              </div>
            )}

            {/* Buttons */}
            <div className="flex gap-3 pt-4 border-t">
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  handleResetDrawing();
                }}
                disabled={loading}
                className="flex-1 px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-800 font-semibold rounded-lg transition disabled:opacity-50"
              >
                {t?.crops?.cancel || 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={loading || coords.length < 3 || !fieldName.trim()}
                className="flex-1 px-4 py-2 bg-green-600 hover:bg-green-700 text-white font-semibold rounded-lg transition disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <Loader className="w-4 h-4 animate-spin" />
                    {t?.crops?.creating || 'Creating...'}
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    {t?.crops?.createField || 'Create Field'}
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
