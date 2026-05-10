import { useEffect, useState } from 'react';
import { Radar, MapPin, Battery, Clock, AlertTriangle, CheckCircle, Plane, Eye } from 'lucide-react';
import api from '../api/axios';
import useFarmStore from '../stores/farmStore';
import useLangStore from '../stores/langStore';
import useSimulationStore from '../stores/simulationStore';

const STATUS_STYLES = {
  PLANNED: { color: 'bg-blue-50 text-blue-700', icon: Clock },
  IN_FLIGHT: { color: 'bg-green-50 text-green-700', icon: Plane },
  COMPLETED: { color: 'bg-gray-100 text-gray-600', icon: CheckCircle },
  CANCELLED: { color: 'bg-red-50 text-red-700', icon: AlertTriangle },
};

const ANOMALY_COLORS = {
  PEST_INFESTATION: 'bg-red-50 border-red-200 text-red-800',
  WATER_STRESS: 'bg-blue-50 border-blue-200 text-blue-800',
  NUTRIENT_DEFICIENCY: 'bg-amber-50 border-amber-200 text-amber-800',
  WEED_GROWTH: 'bg-green-50 border-green-200 text-green-800',
  DISEASE_SPOT: 'bg-purple-50 border-purple-200 text-purple-800',
  SOIL_EROSION: 'bg-orange-50 border-orange-200 text-orange-800',
};

export default function DroneMonitoring() {
  const [flights, setFlights] = useState([]);
  const [anomalies, setAnomalies] = useState([]);
  const [selectedFlight, setSelectedFlight] = useState(null);
  const [loading, setLoading] = useState(true);
  const { selectedFarm } = useFarmStore();
  const { t, lang } = useLangStore();
  const dateFmt = lang === 'fr' ? 'fr-FR' : 'en-GB';

  const STATUS_MAP = {
    PLANNED: { label: t.drones.planned, ...STATUS_STYLES.PLANNED },
    IN_FLIGHT: { label: t.drones.inFlight, ...STATUS_STYLES.IN_FLIGHT },
    COMPLETED: { label: t.drones.completed, ...STATUS_STYLES.COMPLETED },
    CANCELLED: { label: t.drones.cancelled, ...STATUS_STYLES.CANCELLED },
  };

  const ANOMALY_LABELS = {
    PEST_INFESTATION: t.drones.pestInfestation,
    WATER_STRESS: t.drones.waterStress,
    NUTRIENT_DEFICIENCY: t.drones.nutrientDeficiency,
    WEED_GROWTH: t.drones.weedGrowth,
    DISEASE_SPOT: t.drones.diseaseSpot,
    SOIL_EROSION: t.drones.soilErosion,
  };

  const { tick } = useSimulationStore();

  useEffect(() => {
    loadData();
  }, [selectedFarm]);

  useEffect(() => {
    if (tick > 0) loadData(true);
  }, [tick]);

  const loadData = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const params = selectedFarm ? { farmId: selectedFarm.id } : {};
      const [flightsRes, anomaliesRes] = await Promise.all([
        api.get('/drones/flights', { params }),
        api.get('/drones/anomalies'),
      ]);
      setFlights(flightsRes.data);
      setAnomalies(anomaliesRes.data);
    } catch (err) {
      console.error(err);
    }
    if (!silent) setLoading(false);
  };

  const viewFlight = async (flightId) => {
    try {
      const { data } = await api.get(`/drones/flights/${flightId}`);
      setSelectedFlight(data);
    } catch (err) {
      console.error(err);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-purple-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{t.drones.title}</h1>
        <p className="text-sm text-gray-500 mt-1">{t.drones.subtitle}</p>
      </div>

      {/* Flight Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {flights.map((flight) => {
          const status = STATUS_MAP[flight.status];
          const StatusIcon = status.icon;
          return (
            <div
              key={flight.id}
              className="bg-white rounded-xl border border-gray-100 p-5 hover:shadow-lg transition-shadow cursor-pointer"
              onClick={() => viewFlight(flight.id)}
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Radar className="w-5 h-5 text-purple-500" />
                  <h3 className="text-sm font-semibold text-gray-900">{flight.droneName}</h3>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium flex items-center gap-1 ${status.color}`}>
                  <StatusIcon className="w-3 h-3" /> {status.label}
                </span>
              </div>
              <p className="text-xs text-gray-500 mb-2">{flight.farm?.name}</p>
              <div className="grid grid-cols-2 gap-2 text-xs text-gray-500">
                <div className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {flight.startTime ? new Date(flight.startTime).toLocaleDateString(dateFmt) : '—'}
                </div>
                <div className="flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" />
                  {flight.areaCovered ? `${flight.areaCovered} ha` : '—'}
                </div>
                {flight.batteryEnd !== null && (
                  <div className="flex items-center gap-1">
                    <Battery className="w-3.5 h-3.5" />
                    {flight.batteryStart}% → {flight.batteryEnd}%
                  </div>
                )}
                <div className="flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                  {flight._count?.anomalies || 0} {t.drones.anomalies}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Flight Details */}
      {selectedFlight && (
        <div className="bg-white rounded-xl border border-gray-100 p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 bg-purple-100 rounded-xl flex items-center justify-center">
                <Radar className="w-6 h-6 text-purple-600" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-gray-900">{selectedFlight.droneName} — {t.drones.flightDetail}</h3>
                <p className="text-sm text-gray-500">{selectedFlight.farm?.name} — {selectedFlight.areaCovered} ha {t.drones.covered}</p>
              </div>
            </div>
            <button onClick={() => setSelectedFlight(null)} className="text-sm text-gray-400 hover:text-gray-600 cursor-pointer">✕ {t.common.close}</button>
          </div>

          {selectedFlight.anomalies?.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-3">{t.drones.detectedAnomalies} ({selectedFlight.anomalies.length})</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {selectedFlight.anomalies.map((a) => (
                  <div key={a.id} className={`rounded-xl border p-4 ${ANOMALY_COLORS[a.type]}`}>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-semibold">{ANOMALY_LABELS[a.type]}</span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                        a.severity === 'HIGH' ? 'bg-red-500 text-white' :
                        a.severity === 'MEDIUM' ? 'bg-amber-500 text-white' :
                        'bg-green-500 text-white'
                      }`}>{a.severity}</span>
                    </div>
                    <p className="text-xs leading-relaxed">{a.description}</p>
                    <div className="flex items-center gap-2 mt-2 text-[10px] opacity-70">
                      <MapPin className="w-3 h-3" />
                      {a.latitude.toFixed(4)}, {a.longitude.toFixed(4)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* All Anomalies Summary */}
      <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
        <div className="p-5 border-b border-gray-100">
          <h3 className="text-sm font-semibold text-gray-900">{t.drones.allRecentAnomalies}</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500">{t.drones.type}</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500">{t.drones.severity}</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500">{t.drones.description}</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500">{t.drones.coordinates}</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500">{t.drones.dateCol}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {anomalies.map((a) => (
                <tr key={a.id} className="hover:bg-gray-50">
                  <td className="px-5 py-3 font-medium">{ANOMALY_LABELS[a.type]}</td>
                  <td className="px-5 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                      a.severity === 'HIGH' ? 'bg-red-100 text-red-700' :
                      a.severity === 'MEDIUM' ? 'bg-amber-100 text-amber-700' :
                      'bg-green-100 text-green-700'
                    }`}>{a.severity}</span>
                  </td>
                  <td className="px-5 py-3 text-gray-600 max-w-md truncate">{a.description}</td>
                  <td className="px-5 py-3 text-gray-400 text-xs">{a.latitude.toFixed(4)}, {a.longitude.toFixed(4)}</td>
                  <td className="px-5 py-3 text-gray-500">{new Date(a.detectedAt).toLocaleDateString(dateFmt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
