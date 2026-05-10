import { useEffect, useState } from 'react';
import { CloudSun, Thermometer, Droplets, Wind, Sun, AlertTriangle, CloudRain, Snowflake, Flame, CloudLightning } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area } from 'recharts';
import api from '../api/axios';
import useFarmStore from '../stores/farmStore';
import useLangStore from '../stores/langStore';
import useSimulationStore from '../stores/simulationStore';

const ALERT_ICONS = { DROUGHT: Sun, FLOOD: CloudRain, FROST: Snowflake, HEATWAVE: Flame, STORM: CloudLightning, WIND: Wind };
const SEV_COLORS = { LOW: 'border-green-300 bg-green-50', MEDIUM: 'border-amber-300 bg-amber-50', HIGH: 'border-red-300 bg-red-50', CRITICAL: 'border-red-500 bg-red-100' };

export default function Climate() {
  const [weather, setWeather] = useState([]);
  const [forecast, setForecast] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [models, setModels] = useState([]);
  const [selectedModel, setSelectedModel] = useState(null);
  const { selectedFarm } = useFarmStore();
  const { t, lang } = useLangStore();
  const { tick } = useSimulationStore();
  const dateFmt = lang === 'fr' ? 'fr-FR' : 'en-GB';

  useEffect(() => {
    // load models first, then weather (loadData will be triggered when selectedModel is set)
    (async () => {
      try {
        const res = await api.get('/weather/models/list');
        setModels(res.data || []);
        const useModel = localStorage.getItem('weather.useModel') === 'true';
        const stored = useModel ? localStorage.getItem('weather.selectedModel') : null;
        const hasStoredModel = stored && (res.data || []).some((item) => item.name === stored);
        setSelectedModel(hasStoredModel ? stored : '');
        if (!hasStoredModel) loadData();
      } catch (e) {
        // ignore
        loadData();
      }
    })();
  }, [selectedFarm]);

  useEffect(() => {
    if (tick > 0) loadData(true);
  }, [tick]);

  useEffect(() => {
    // when model changes, reload data
    if (selectedModel !== null) {
      if (selectedModel) {
        localStorage.setItem('weather.useModel', 'true');
        localStorage.setItem('weather.selectedModel', selectedModel);
      } else {
        localStorage.setItem('weather.useModel', 'false');
        localStorage.removeItem('weather.selectedModel');
      }
      loadData();
    }
  }, [selectedModel]);

  const loadData = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const baseParams = selectedFarm ? { farmId: selectedFarm.id } : {};
      const params = selectedModel ? { ...baseParams, model: selectedModel } : baseParams;
      const [wRes, fRes, aRes] = await Promise.all([
        api.get('/weather', { params }),
        api.get('/weather/forecast', { params }),
        api.get('/weather/alerts'),
      ]);
      setWeather(Array.isArray(wRes.data) ? wRes.data : (wRes.data ? [wRes.data] : []));
      setForecast(Array.isArray(fRes.data) ? fRes.data : (fRes.data ? [fRes.data] : []));
      setAlerts(aRes.data);
    } catch (err) {
      console.error(err);
    }
    if (!silent) setLoading(false);
  };

  const current = weather[0];

  const tempChart = [...weather].reverse().map((w) => ({
    time: new Date(w.recordedAt).toLocaleDateString(dateFmt, { day: '2-digit', month: '2-digit' }),
    temp: parseFloat(w.temperature.toFixed(1)),
    humidity: parseFloat(w.humidity.toFixed(0)),
  }));

  const forecastChart = forecast.map((w) => ({
    day: new Date(w.recordedAt).toLocaleDateString(dateFmt, { weekday: 'short', day: '2-digit' }),
    temp: parseFloat(w.temperature.toFixed(1)),
    rain: parseFloat(w.rainfall.toFixed(1)),
    condition: w.condition,
  }));

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-cyan-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold text-gray-900">{t.climate.title}</h1>
          {models.length > 0 && (
            <select
              value={selectedModel || ''}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="ml-3 text-sm bg-white border border-gray-200 text-gray-700 px-2 py-1 rounded-lg"
            >
              <option value="">Live farm weather</option>
              {models.map((m) => (
                <option key={m.name} value={m.name}>{m.name}</option>
              ))}
            </select>
          )}
          {selectedModel && (
            <span className="text-xs bg-gray-100 px-2 py-1 rounded text-gray-500">{selectedModel}</span>
          )}
        </div>
        <p className="text-sm text-gray-500 mt-1">{t.climate.subtitle}</p>
      </div>

      {/* Current Weather */}
      {current && (
        <div className="bg-gradient-to-br from-sky-500 to-blue-600 rounded-2xl p-6 text-white shadow-xl">
          <div className="flex items-center justify-between flex-wrap gap-6">
            <div>
              <p className="text-sm text-white/80 font-medium">{t.climate.currentConditions}</p>
              <div className="flex items-baseline gap-3 mt-2">
                <span className="text-6xl font-bold">{current.temperature.toFixed(1)}°</span>
                <div>
                  <p className="text-lg font-medium">{current.condition}</p>
                  <p className="text-sm text-white/70">{selectedFarm?.location}</p>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-6">
              {[
                { icon: Droplets, label: t.climate.humidityLabel, value: `${current.humidity.toFixed(0)}%` },
                { icon: Wind, label: t.climate.windLabel, value: `${current.windSpeed.toFixed(1)} km/h` },
                { icon: CloudRain, label: t.climate.rainLabel, value: `${current.rainfall.toFixed(1)} mm` },
                { icon: Sun, label: t.climate.uvLabel, value: current.uvIndex?.toFixed(1) || '—' },
              ].map(({ icon: Icon, label, value }) => (
                <div key={label} className="text-center">
                  <Icon className="w-6 h-6 mx-auto mb-1 text-white/80" />
                  <p className="text-lg font-bold">{value}</p>
                  <p className="text-xs text-white/70">{label}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Climate Alerts */}
      {alerts.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" /> {t.climate.activeClimateAlerts}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {alerts.map((a) => {
              const Icon = ALERT_ICONS[a.type] || AlertTriangle;
              return (
                <div key={a.id} className={`rounded-xl border-l-4 p-4 ${SEV_COLORS[a.severity]}`}>
                  <div className="flex items-start gap-3">
                    <Icon className="w-5 h-5 mt-0.5 flex-shrink-0 text-gray-700" />
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold text-gray-900">{a.title}</h3>
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          a.severity === 'CRITICAL' ? 'bg-red-500 text-white' :
                          a.severity === 'HIGH' ? 'bg-red-100 text-red-700' :
                          a.severity === 'MEDIUM' ? 'bg-amber-100 text-amber-700' :
                          'bg-green-100 text-green-700'
                        }`}>{a.severity}</span>
                      </div>
                      <p className="text-xs text-gray-600 mt-1">{a.description}</p>
                      <p className="text-[10px] text-gray-400 mt-2">
                        {a.region} — {new Date(a.startDate).toLocaleDateString(dateFmt)}
                        {a.endDate && ` — ${new Date(a.endDate).toLocaleDateString(dateFmt)}`}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-gray-100 p-5">
          <h3 className="text-sm font-semibold text-gray-900 mb-4">{t.climate.tempHumidity14d}</h3>
          <ResponsiveContainer width="100%" height={250}>
            <LineChart data={tempChart}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="time" tick={{ fontSize: 10 }} stroke="#94a3b8" />
              <YAxis yAxisId="left" tick={{ fontSize: 10 }} stroke="#ef4444" />
              <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10 }} stroke="#3b82f6" />
              <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }} />
              <Line yAxisId="left" type="monotone" dataKey="temp" stroke="#ef4444" strokeWidth={2} name={t.climate.tempC} dot={false} />
              <Line yAxisId="right" type="monotone" dataKey="humidity" stroke="#3b82f6" strokeWidth={2} name={t.climate.humidityPercent} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white rounded-xl border border-gray-100 p-5">
          <h3 className="text-sm font-semibold text-gray-900 mb-4">{t.climate.forecast10d}</h3>
          <ResponsiveContainer width="100%" height={250}>
            <AreaChart data={forecastChart}>
              <defs>
                <linearGradient id="tempGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="day" tick={{ fontSize: 10 }} stroke="#94a3b8" />
              <YAxis tick={{ fontSize: 10 }} stroke="#94a3b8" />
              <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }} />
              <Area type="monotone" dataKey="temp" stroke="#f59e0b" fill="url(#tempGrad)" strokeWidth={2} name={t.climate.tempC} />
              <Area type="monotone" dataKey="rain" stroke="#3b82f6" fill="#3b82f620" strokeWidth={2} name={t.climate.rainMm} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Forecast Cards */}
      <div>
        <h2 className="text-sm font-semibold text-gray-700 mb-3">{t.climate.detailedForecast}</h2>
        <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2">
          {forecast.map((f, i) => (
            <div key={i} className="bg-white rounded-xl border border-gray-100 p-3 text-center hover:shadow-md transition-shadow">
              <p className="text-[10px] text-gray-400 font-medium">
                {new Date(f.recordedAt).toLocaleDateString(dateFmt, { weekday: 'short' })}
              </p>
              <p className="text-xs text-gray-500">
                {new Date(f.recordedAt).toLocaleDateString(dateFmt, { day: '2-digit', month: '2-digit' })}
              </p>
              <p className="text-lg mt-1">
                {f.condition === 'Sunny' ? '☀️' : f.condition === 'Rainy' ? '🌧️' : f.condition === 'Cloudy' ? '☁️' : f.condition === 'Stormy' ? '⛈️' : '⛅'}
              </p>
              <p className="text-sm font-bold text-gray-900">{f.temperature.toFixed(0)}°</p>
              {f.rainfall > 0 && <p className="text-[10px] text-blue-500">{f.rainfall.toFixed(1)}mm</p>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
