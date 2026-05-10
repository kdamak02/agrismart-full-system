import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Droplets, Sprout, CloudSun, Bug, Radar, Package, AlertTriangle,
  TrendingUp, TrendingDown, Thermometer, Wind, Gauge
} from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import useDashboardStore from '../stores/dashboardStore';
import useFarmStore from '../stores/farmStore';
import useLangStore from '../stores/langStore';
import useSimulationStore from '../stores/simulationStore';
import api from '../api/axios';

const COLORS = ['#22c55e', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];

const mockWaterChart = Array.from({ length: 14 }, (_, i) => ({
  day: `J-${13 - i}`,
  liters: 5000 + Math.random() * 4000,
}));

export default function Dashboard() {
  const { stats, activity, loading, fetchStats } = useDashboardStore();
  const { selectedFarm } = useFarmStore();
  const { t, lang } = useLangStore();
  const { tick } = useSimulationStore();
  const dateFmt = lang === 'fr' ? 'fr-FR' : 'en-GB';
  const [models, setModels] = useState([]);
  const [currentModel, setCurrentModel] = useState(null);

  const resourceNameByType = {
    FERTILIZER: t.dashboard.fertilizer,
    PESTICIDE: t.dashboard.pesticides,
    HERBICIDE: t.resources?.herbicide || 'Herbicide',
    SEED: t.dashboard.seeds,
    WATER: t.dashboard.waterLabel,
    FUEL: t.dashboard.fuel,
    LABOR: t.dashboard.labor,
    EQUIPMENT: t.resources?.equipment || 'Equipment',
    FEED: t.resources?.feed || 'Feed',
  };

  const resourcePie = (stats?.resourceCostBreakdown || [])
    .map((item) => ({
      name: resourceNameByType[item.type] || item.type,
      value: Number(item.totalCost || 0),
    }))
    .filter((item) => item.value > 0);

  useEffect(() => {
    fetchStats(false, selectedFarm?.id || null);
    // read persisted model selection from localStorage and load available models
    (async () => {
      try {
        const res = await api.get('/weather/models/list');
        setModels(res.data || []);
      } catch (e) {
        // ignore
      }
    })();
    try {
      const useModel = localStorage.getItem('weather.useModel') === 'true';
      const stored = useModel ? localStorage.getItem('weather.selectedModel') : null;
      setCurrentModel(stored || '');
    } catch (e) {
      // ignore
    }
  }, [fetchStats, selectedFarm?.id]);

  useEffect(() => {
    if (tick > 0) fetchStats(true, selectedFarm?.id || null);
  }, [tick, selectedFarm?.id]);

  if (loading || !stats) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const statCards = [
    { label: t.dashboard.irrigationZones, value: stats.irrigationZones, sub: `${stats.activeIrrigationZones} ${t.dashboard.activeZones}`, icon: Droplets, color: 'text-blue-500', bg: 'bg-blue-50' },
    { label: t.dashboard.waterUsedToday, value: `${(stats.waterUsedToday / 1000).toFixed(1)}k L`, sub: t.dashboard.rlOptimization, icon: Gauge, color: 'text-cyan-500', bg: 'bg-cyan-50' },
    { label: t.dashboard.diseaseDetections, value: stats.diseaseDetections, sub: t.dashboard.dlStaticModel, icon: Bug, color: 'text-red-500', bg: 'bg-red-50' },
    { label: t.dashboard.droneFlights, value: stats.droneFlights, sub: t.dashboard.automatedSurveillance, icon: Radar, color: 'text-purple-500', bg: 'bg-purple-50' },
    { label: t.dashboard.totalResourceCost, value: `${stats.totalResourceCost.toFixed(0)} TND`, sub: t.dashboard.thisMonth, icon: Package, color: 'text-amber-500', bg: 'bg-amber-50' },
    { label: t.dashboard.unreadAlerts, value: stats.unreadAlerts, sub: t.dashboard.toHandle, icon: AlertTriangle, color: 'text-orange-500', bg: 'bg-orange-50' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{t.dashboard.title}</h1>
        <p className="text-sm text-gray-500 mt-1">
          {selectedFarm?.name || t.dashboard.allFarms} — {t.dashboard.subtitle}
        </p>
      </div>

      {/* Weather Banner */}
      {stats.latestWeather && (
        <div className="bg-gradient-to-r from-accent-500 to-cyan-500 rounded-2xl p-5 text-white shadow-lg">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div>
              <div className="flex items-center gap-3">
                <p className="text-sm font-medium text-white/80">{t.dashboard.currentWeather} — {selectedFarm?.location}</p>
                {models.length > 0 && (
                  <select
                    value={currentModel || ''}
                    onChange={(e) => {
                      try {
                        if (e.target.value) {
                          localStorage.setItem('weather.useModel', 'true');
                          localStorage.setItem('weather.selectedModel', e.target.value);
                        } else {
                          localStorage.setItem('weather.useModel', 'false');
                          localStorage.removeItem('weather.selectedModel');
                        }
                      } catch (err) {}
                      setCurrentModel(e.target.value);
                      // refresh stats to reflect possible model change
                      fetchStats(true, selectedFarm?.id || null);
                    }}
                    className="ml-3 text-xs bg-white text-gray-700 px-2 py-1 rounded-lg"
                  >
                    <option value="">Live weather</option>
                    {models.map((m) => (
                      <option key={m.name} value={m.name}>{m.name}</option>
                    ))}
                  </select>
                )}
                {currentModel && <p className="text-xs text-white/70 mt-1">Demo data: {currentModel}</p>}
              </div>
              <div className="flex items-center gap-3 mt-2">
                <Thermometer className="w-8 h-8" />
                <span className="text-4xl font-bold">{stats.latestWeather.temperature.toFixed(1)}°C</span>
                <span className="text-lg ml-2">{stats.latestWeather.condition}</span>
              </div>
            </div>
            <div className="flex gap-6 text-sm">
              <div className="text-center">
                <Droplets className="w-5 h-5 mx-auto mb-1" />
                <p className="font-semibold">{stats.latestWeather.humidity.toFixed(0)}%</p>
                <p className="text-white/70">{t.dashboard.humidity}</p>
              </div>
              <div className="text-center">
                <Wind className="w-5 h-5 mx-auto mb-1" />
                <p className="font-semibold">{stats.latestWeather.windSpeed.toFixed(1)} km/h</p>
                <p className="text-white/70">{t.dashboard.wind}</p>
              </div>
              <div className="text-center">
                <CloudSun className="w-5 h-5 mx-auto mb-1" />
                <p className="font-semibold">{stats.latestWeather.rainfall.toFixed(1)} mm</p>
                <p className="text-white/70">{t.dashboard.rain}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {statCards.map((card) => (
          <div key={card.label} className="bg-white rounded-xl border border-gray-100 p-5 hover:shadow-lg hover:shadow-gray-100 transition-shadow">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">{card.label}</p>
                <p className="text-2xl font-bold text-gray-900 mt-1">{card.value}</p>
                <p className="text-xs text-gray-400 mt-1">{card.sub}</p>
              </div>
              <div className={`w-12 h-12 ${card.bg} rounded-xl flex items-center justify-center`}>
                <card.icon className={`w-6 h-6 ${card.color}`} />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Water Usage Chart */}
        <div className="lg:col-span-2 bg-white rounded-xl border border-gray-100 p-5">
          <h3 className="text-sm font-semibold text-gray-900 mb-4">{t.dashboard.waterConsumption14d}</h3>
          <ResponsiveContainer width="100%" height={250}>
            <AreaChart data={mockWaterChart}>
              <defs>
                <linearGradient id="waterGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="day" tick={{ fontSize: 11 }} stroke="#94a3b8" />
              <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" />
              <Tooltip
                contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                formatter={(v) => [`${v.toFixed(0)} L`, t.dashboard.water]}
              />
              <Area type="monotone" dataKey="liters" stroke="#3b82f6" fill="url(#waterGrad)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* Resource Costs Pie */}
        <div className="bg-white rounded-xl border border-gray-100 p-5">
          <h3 className="text-sm font-semibold text-gray-900 mb-4">{t.dashboard.costDistribution}</h3>
          <ResponsiveContainer width="100%" height={200}>
            <PieChart>
              <Pie data={resourcePie} cx="50%" cy="50%" innerRadius={50} outerRadius={80} paddingAngle={3} dataKey="value">
                {resourcePie.map((_, i) => (
                  <Cell key={i} fill={COLORS[i % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip formatter={(v) => [`${v} TND`]} contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }} />
            </PieChart>
          </ResponsiveContainer>
          <div className="grid grid-cols-2 gap-1 mt-3">
            {resourcePie.map((item, i) => (
              <div key={item.name} className="flex items-center gap-1.5 text-xs text-gray-600">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: COLORS[i] }} />
                {item.name}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Activity */}
      {activity && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Recent Alerts */}
          <div className="bg-white rounded-xl border border-gray-100 p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-gray-900">{t.dashboard.recentAlerts}</h3>
              <Link to="/alerts" className="text-xs text-primary-600 hover:underline">{t.common.viewAll}</Link>
            </div>
            <div className="space-y-3">
              {activity.recentAlerts.map((alert) => (
                <div key={alert.id} className="flex items-start gap-3">
                  <div className={`w-2 h-2 mt-1.5 rounded-full flex-shrink-0 ${
                    alert.priority === 'HIGH' || alert.priority === 'CRITICAL' ? 'bg-red-500' :
                    alert.priority === 'MEDIUM' ? 'bg-amber-500' : 'bg-green-500'
                  }`} />
                  <div>
                    <p className="text-sm font-medium text-gray-800">{alert.title}</p>
                    <p className="text-xs text-gray-400">{new Date(alert.createdAt).toLocaleDateString(dateFmt)}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Recent Detections */}
          <div className="bg-white rounded-xl border border-gray-100 p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-gray-900">{t.dashboard.recentDetections}</h3>
              <Link to="/diseases" className="text-xs text-primary-600 hover:underline">{t.common.viewAll}</Link>
            </div>
            <div className="space-y-3">
              {activity.recentDetections.map((d) => (
                <div key={d.id} className="flex items-start gap-3">
                  <Bug className={`w-4 h-4 mt-0.5 flex-shrink-0 ${
                    d.severity === 'HIGH' ? 'text-red-500' : d.severity === 'MEDIUM' ? 'text-amber-500' : 'text-green-500'
                  }`} />
                  <div>
                    <p className="text-sm font-medium text-gray-800">{d.diseaseName}</p>
                    <p className="text-xs text-gray-400">{d.cropType} — {d.confidence}% {t.dashboard.confidence}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Recent Irrigation */}
          <div className="bg-white rounded-xl border border-gray-100 p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-gray-900">{t.dashboard.recentIrrigation}</h3>
              <Link to="/irrigation" className="text-xs text-primary-600 hover:underline">{t.common.viewAll}</Link>
            </div>
            <div className="space-y-3">
              {activity.recentLogs.map((log) => (
                <div key={log.id} className="flex items-start gap-3">
                  <Droplets className="w-4 h-4 mt-0.5 text-blue-500 flex-shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-gray-800">{log.zone?.name}</p>
                    <p className="text-xs text-gray-400">{log.waterUsed}L — {log.duration}min — {log.triggeredBy}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
