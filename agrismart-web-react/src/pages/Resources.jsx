import { useEffect, useState } from 'react';
import { Package, TrendingUp, DollarSign, Droplets, Fuel, Wrench, Leaf, Bug, Wheat } from 'lucide-react';
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import api from '../api/axios';
import useFarmStore from '../stores/farmStore';
import useLangStore from '../stores/langStore';
import useSimulationStore from '../stores/simulationStore';

const COLORS = ['#22c55e', '#ef4444', '#f59e0b', '#3b82f6', '#06b6d4', '#8b5cf6', '#ec4899', '#f97316', '#84cc16'];
const TYPE_ICONS = {
  FERTILIZER: Leaf, PESTICIDE: Bug, HERBICIDE: Wheat, SEED: Wheat,
  WATER: Droplets, FUEL: Fuel, LABOR: Wrench, EQUIPMENT: Wrench, FEED: Package,
};

const EMPTY_FERT_FORM = {
  crop_type: '',
  region: '',
  governorate: '',
  soil_type: '',
  soil_n: 90,
  soil_p: 40,
  soil_k: 120,
  temperature: 24,
  humidity: 55,
  moisture: 45,
  area_hectares: 1,
};

export default function Resources() {
  const [resources, setResources] = useState([]);
  const [summary, setSummary] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: 25,
    totalItems: 0,
    totalPages: 1,
    hasNext: false,
    hasPrev: false,
  });
  const [fertMeta, setFertMeta] = useState(null);
  const [fertForm, setFertForm] = useState(EMPTY_FERT_FORM);
  const [fertResult, setFertResult] = useState(null);
  const [fertLoading, setFertLoading] = useState(false);
  const [fertError, setFertError] = useState('');
  const [useSimulationSensors, setUseSimulationSensors] = useState(true);
  const { selectedFarm } = useFarmStore();
  const { t, lang } = useLangStore();
  const dateFmt = lang === 'fr' ? 'fr-FR' : 'en-GB';

  const TYPE_LABELS = {
    FERTILIZER: t.resources.fertilizer, PESTICIDE: t.resources.pesticide, HERBICIDE: t.resources.herbicide,
    SEED: t.resources.seed, WATER: t.resources.water, FUEL: t.resources.fuel,
    LABOR: t.resources.labor, EQUIPMENT: t.resources.equipment, FEED: t.resources.feed,
  };

  const tick = useSimulationStore((state) => state.tick);
  const simulationRunning = useSimulationStore((state) => state.running);
  const sensorAverages = useSimulationStore((state) => state.sensorAverages);
  const latestZones = useSimulationStore((state) => state.latestZones);

  useEffect(() => {
    loadData();
  }, [selectedFarm, filter, page, pageSize]);

  useEffect(() => {
    loadFertilizerMeta();
  }, [selectedFarm]);

  useEffect(() => {
    if (tick > 0) loadData(true);
  }, [tick]);

  useEffect(() => {
    if (!simulationRunning || !useSimulationSensors) return;

    const updates = {};
    const temperature = Number(sensorAverages?.TEMPERATURE);
    const humidity = Number(sensorAverages?.HUMIDITY);
    let moisture = Number(sensorAverages?.SOIL_MOISTURE);

    if (Number.isFinite(temperature)) {
      updates.temperature = parseFloat(temperature.toFixed(1));
    }
    if (Number.isFinite(humidity)) {
      updates.humidity = parseFloat(humidity.toFixed(1));
    }

    if (!Number.isFinite(moisture) && Array.isArray(latestZones) && latestZones.length > 0) {
      const zoneMoistures = latestZones
        .map((zone) => Number(zone?.soilMoisture))
        .filter((value) => Number.isFinite(value));
      if (zoneMoistures.length > 0) {
        moisture = zoneMoistures.reduce((sum, value) => sum + value, 0) / zoneMoistures.length;
      }
    }
    if (Number.isFinite(moisture)) {
      updates.moisture = parseFloat(moisture.toFixed(1));
    }

    if (Object.keys(updates).length === 0) return;

    setFertForm((prev) => {
      const next = { ...prev };
      let changed = false;

      for (const [key, value] of Object.entries(updates)) {
        if (Number(prev[key]) !== Number(value)) {
          next[key] = value;
          changed = true;
        }
      }

      return changed ? next : prev;
    });
  }, [simulationRunning, useSimulationSensors, sensorAverages, latestZones]);

  const loadData = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const params = {
        ...(selectedFarm ? { farmId: selectedFarm.id } : {}),
        ...(filter ? { type: filter } : {}),
        page,
        pageSize,
      };
      const [resRes, sumRes] = await Promise.all([
        api.get('/resources', { params }),
        api.get('/resources/summary', {
          params: selectedFarm ? { farmId: selectedFarm.id } : {},
        }),
      ]);

      const payload = resRes.data;
      const pagedResources = Array.isArray(payload) ? payload : (payload?.data || []);
      const serverPagination = Array.isArray(payload)
        ? null
        : payload?.pagination;

      setResources(pagedResources);
      setSummary(Array.isArray(sumRes.data) ? sumRes.data : []);

      if (serverPagination) {
        setPagination({
          page: Number(serverPagination.page || page),
          pageSize: Number(serverPagination.pageSize || pageSize),
          totalItems: Number(serverPagination.totalItems || 0),
          totalPages: Number(serverPagination.totalPages || 1),
          hasNext: Boolean(serverPagination.hasNext),
          hasPrev: Boolean(serverPagination.hasPrev),
        });

        if (page > Number(serverPagination.totalPages || 1)) {
          setPage(Number(serverPagination.totalPages || 1));
        }
      } else {
        setPagination({
          page,
          pageSize,
          totalItems: pagedResources.length,
          totalPages: 1,
          hasNext: false,
          hasPrev: false,
        });
      }
    } catch (err) {
      console.error(err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const loadFertilizerMeta = async () => {
    try {
      const res = await api.get('/fertilizer/meta');
      const meta = res.data || null;
      setFertMeta(meta);

      const defaults = meta?.defaults || {};
      const options = meta?.options || {};

      setFertForm((prev) => ({
        crop_type: prev.crop_type || options.crop_types?.[0] || '',
        region: prev.region || options.regions?.[0] || '',
        governorate: prev.governorate || options.governorates?.[0] || '',
        soil_type: prev.soil_type || options.soil_types?.[0] || '',
        soil_n: Number(defaults.soil_n ?? prev.soil_n),
        soil_p: Number(defaults.soil_p ?? prev.soil_p),
        soil_k: Number(defaults.soil_k ?? prev.soil_k),
        temperature: Number(defaults.temperature ?? prev.temperature),
        humidity: Number(defaults.humidity ?? prev.humidity),
        moisture: Number(defaults.moisture ?? prev.moisture),
        area_hectares: Number(defaults.area_hectares ?? prev.area_hectares),
      }));
    } catch (err) {
      console.error('Fertilizer meta error:', err);
      setFertMeta(null);
      setFertError(err?.response?.data?.error || err.message || 'Failed to load fertilizer model metadata');
    }
  };

  const runFertilizerRecommendation = async () => {
    setFertLoading(true);
    setFertError('');
    setFertResult(null);
    try {
      const payload = {
        crop_type: fertForm.crop_type,
        region: fertForm.region,
        governorate: fertForm.governorate,
        soil_type: fertForm.soil_type,
        soil_n: Number(fertForm.soil_n),
        soil_p: Number(fertForm.soil_p),
        soil_k: Number(fertForm.soil_k),
        temperature: Number(fertForm.temperature),
        humidity: Number(fertForm.humidity),
        moisture: Number(fertForm.moisture),
        area_hectares: Number(fertForm.area_hectares),
      };
      const res = await api.post('/fertilizer/recommend', payload);
      setFertResult(res.data?.recommendation || null);
    } catch (err) {
      console.error('Fertilizer recommend error:', err);
      setFertError(err?.response?.data?.error || err.message || 'Fertilizer recommendation failed');
    }
    setFertLoading(false);
  };

  const totalCost = summary.reduce((acc, s) => acc + s.totalCost, 0);
  const pieData = summary.map((s) => ({ name: TYPE_LABELS[s.type] || s.type, value: parseFloat(s.totalCost.toFixed(2)) }));
  const barData = summary.map((s) => ({ name: TYPE_LABELS[s.type] || s.type, cost: parseFloat(s.totalCost.toFixed(2)), count: s.count }));
  const fertOptions = fertMeta?.options || {};
  const fertRecommended = fertResult?.recommended || null;
  const fertDosage = fertResult?.dosage || null;
  const fertRanks = Array.isArray(fertResult?.options) ? fertResult.options : [];
  const fertWarnings = Array.isArray(fertResult?.warnings) ? fertResult.warnings : [];

  const totalEntries = Number.isFinite(Number(pagination.totalItems))
    ? Number(pagination.totalItems)
    : resources.length;
  const startItem = totalEntries === 0
    ? 0
    : ((Number(pagination.page) - 1) * Number(pagination.pageSize) + 1);
  const endItem = totalEntries === 0
    ? 0
    : Math.min(totalEntries, Number(pagination.page) * Number(pagination.pageSize));

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-amber-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{t.resources.title}</h1>
        <p className="text-sm text-gray-500 mt-1">{t.resources.subtitle}</p>
      </div>

      <div className="bg-white rounded-xl border border-gray-100 p-5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h3 className="text-sm font-semibold text-gray-900">{t.resources.fertilizerAiTitle || 'AI fertilizer recommendation'}</h3>
            <p className="text-xs text-gray-500 mt-0.5">{t.resources.fertilizerAiSubtitle || 'Live model inference from your deployed fertilizer artifacts'}</p>
          </div>
          <span className={`text-[11px] font-semibold px-2 py-1 rounded-md ${fertMeta ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
            {fertMeta ? (t.resources.modelReady || 'Model ready') : (t.resources.modelLoading || 'Model loading...')}
          </span>
        </div>

        <div className="mt-3 flex items-center justify-between flex-wrap gap-2">
          <label className="inline-flex items-center gap-2 text-xs text-gray-600 cursor-pointer">
            <input
              type="checkbox"
              checked={useSimulationSensors}
              onChange={(e) => setUseSimulationSensors(e.target.checked)}
              className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
            />
            {t.resources.useSimulationSensors || 'Use simulation sensor data (temp/humidity/moisture)'}
          </label>
          <span className={`text-[11px] px-2 py-1 rounded-md border ${simulationRunning && useSimulationSensors ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-gray-50 text-gray-500 border-gray-200'}`}>
            {simulationRunning && useSimulationSensors
              ? `${t.resources.sensorSyncActive || 'Sensor sync active'}: T ${Number(fertForm.temperature).toFixed(1)} | H ${Number(fertForm.humidity).toFixed(1)} | M ${Number(fertForm.moisture).toFixed(1)}`
              : (t.resources.sensorSyncInactive || 'Simulation sync inactive')}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mt-4">
          <select
            value={fertForm.crop_type}
            onChange={(e) => setFertForm((prev) => ({ ...prev, crop_type: e.target.value }))}
            className="border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-700"
          >
            {(fertOptions.crop_types || []).map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
          <select
            value={fertForm.region}
            onChange={(e) => setFertForm((prev) => ({ ...prev, region: e.target.value }))}
            className="border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-700"
          >
            {(fertOptions.regions || []).map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
          <select
            value={fertForm.governorate}
            onChange={(e) => setFertForm((prev) => ({ ...prev, governorate: e.target.value }))}
            className="border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-700"
          >
            {(fertOptions.governorates || []).map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
          <select
            value={fertForm.soil_type}
            onChange={(e) => setFertForm((prev) => ({ ...prev, soil_type: e.target.value }))}
            className="border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-700"
          >
            {(fertOptions.soil_types || []).map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3 mt-3">
          <input type="number" step="0.1" value={fertForm.soil_n} onChange={(e) => setFertForm((prev) => ({ ...prev, soil_n: e.target.value }))} className="border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-700" placeholder="Soil N" />
          <input type="number" step="0.1" value={fertForm.soil_p} onChange={(e) => setFertForm((prev) => ({ ...prev, soil_p: e.target.value }))} className="border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-700" placeholder="Soil P" />
          <input type="number" step="0.1" value={fertForm.soil_k} onChange={(e) => setFertForm((prev) => ({ ...prev, soil_k: e.target.value }))} className="border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-700" placeholder="Soil K" />
          <input type="number" step="0.1" value={fertForm.temperature} onChange={(e) => setFertForm((prev) => ({ ...prev, temperature: e.target.value }))} className="border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-700" placeholder="Temp" />
          <input type="number" step="0.1" value={fertForm.humidity} onChange={(e) => setFertForm((prev) => ({ ...prev, humidity: e.target.value }))} className="border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-700" placeholder="Humidity" />
          <input type="number" step="0.1" value={fertForm.moisture} onChange={(e) => setFertForm((prev) => ({ ...prev, moisture: e.target.value }))} className="border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-700" placeholder="Moisture" />
          <input type="number" step="0.1" min="0.1" value={fertForm.area_hectares} onChange={(e) => setFertForm((prev) => ({ ...prev, area_hectares: e.target.value }))} className="border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-700" placeholder="Area (ha)" />
        </div>

        <div className="mt-3 flex items-center gap-3 flex-wrap">
          <button
            onClick={runFertilizerRecommendation}
            disabled={fertLoading || !fertMeta}
            className="px-4 py-2 rounded-lg text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {fertLoading ? (t.resources.analyzing || 'Analyzing...') : (t.resources.getRecommendation || 'Get recommendation')}
          </button>
          {fertError && <span className="text-xs text-red-600">{fertError}</span>}
        </div>

        {fertRecommended && (
          <div className="mt-4 grid grid-cols-1 md:grid-cols-4 gap-3 text-sm">
            <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3">
              <p className="text-xs text-emerald-700">{t.resources.recommendedType || 'Recommended type'}</p>
              <p className="font-bold text-emerald-900 mt-1">{fertRecommended.type}</p>
            </div>
            <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
              <p className="text-xs text-gray-500">{t.resources.confidence || 'Confidence'}</p>
              <p className="font-bold text-gray-900 mt-1">{((Number(fertRecommended.confidence || 0)) * 100).toFixed(1)}%</p>
            </div>
            <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
              <p className="text-xs text-gray-500">{t.resources.application || 'Application'}</p>
              <p className="font-bold text-gray-900 mt-1">{fertRecommended.application_method || '—'}</p>
            </div>
            <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
              <p className="text-xs text-gray-500">{t.resources.estimatedCost || 'Estimated cost'}</p>
              <p className="font-bold text-gray-900 mt-1">{Number(fertRecommended.estimated_total_cost_tnd || 0).toFixed(2)} TND</p>
            </div>
          </div>
        )}

        {fertDosage && (
          <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
            <div className="bg-white border border-gray-200 rounded-lg p-3">
              <p className="text-xs text-gray-500">N dose</p>
              <p className="font-semibold text-gray-900">{Number(fertDosage.nitrogen_kg_ha || 0).toFixed(1)} kg/ha</p>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg p-3">
              <p className="text-xs text-gray-500">P dose</p>
              <p className="font-semibold text-gray-900">{Number(fertDosage.phosphorus_kg_ha || 0).toFixed(1)} kg/ha</p>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg p-3">
              <p className="text-xs text-gray-500">K dose</p>
              <p className="font-semibold text-gray-900">{Number(fertDosage.potassium_kg_ha || 0).toFixed(1)} kg/ha</p>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg p-3">
              <p className="text-xs text-gray-500">Total dose</p>
              <p className="font-semibold text-gray-900">{Number(fertDosage.total_kg_for_area || 0).toFixed(1)} kg</p>
            </div>
          </div>
        )}

        {fertRanks.length > 0 && (
          <div className="mt-3 overflow-x-auto border border-gray-100 rounded-lg">
            <table className="w-full text-xs">
              <thead className="bg-gray-50 text-gray-500">
                <tr>
                  <th className="px-3 py-2 text-left">Type</th>
                  <th className="px-3 py-2 text-left">Confidence</th>
                  <th className="px-3 py-2 text-left">Price/kg</th>
                  <th className="px-3 py-2 text-left">Cost (area)</th>
                  <th className="px-3 py-2 text-left">Application</th>
                </tr>
              </thead>
              <tbody>
                {fertRanks.map((opt) => (
                  <tr key={`${opt.type}-${opt.is_recommended ? 'best' : 'alt'}`} className={`border-t border-gray-100 ${opt.is_recommended ? 'bg-emerald-50/50' : ''}`}>
                    <td className="px-3 py-2 font-semibold text-gray-900">{opt.type}{opt.is_recommended ? ' ⭐' : ''}</td>
                    <td className="px-3 py-2 text-gray-700">{(Number(opt.confidence || 0) * 100).toFixed(1)}%</td>
                    <td className="px-3 py-2 text-gray-700">{Number(opt.price_per_kg_tnd || 0).toFixed(2)} TND</td>
                    <td className="px-3 py-2 text-gray-700">{Number(opt.estimated_total_cost_tnd || 0).toFixed(2)} TND</td>
                    <td className="px-3 py-2 text-gray-700">{opt.application_method || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {fertWarnings.length > 0 && (
          <div className="mt-3 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
            {fertWarnings.join(' | ')}
          </div>
        )}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-gradient-to-br from-amber-500 to-orange-500 rounded-xl p-5 text-white shadow-lg">
          <DollarSign className="w-8 h-8 mb-2 text-white/80" />
          <p className="text-3xl font-bold">{totalCost.toFixed(0)} TND</p>
          <p className="text-sm text-white/80">{t.resources.totalResourceCost}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 p-5">
          <Package className="w-8 h-8 mb-2 text-amber-500" />
          <p className="text-3xl font-bold text-gray-900">{totalEntries}</p>
          <p className="text-sm text-gray-500">{t.resources.entriesRecorded}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 p-5">
          <TrendingUp className="w-8 h-8 mb-2 text-green-500" />
          <p className="text-3xl font-bold text-gray-900">{summary.length}</p>
          <p className="text-sm text-gray-500">{t.resources.resourceTypes}</p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-gray-100 p-5">
          <h3 className="text-sm font-semibold text-gray-900 mb-4">{t.resources.costByType}</h3>
          <ResponsiveContainer width="100%" height={280}>
            <PieChart>
              <Pie data={pieData} cx="50%" cy="50%" innerRadius={60} outerRadius={100} paddingAngle={3} dataKey="value" label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}>
                {pieData.map((_, i) => (
                  <Cell key={i} fill={COLORS[i % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip formatter={(v) => [`${v} TND`]} contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }} />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white rounded-xl border border-gray-100 p-5">
          <h3 className="text-sm font-semibold text-gray-900 mb-4">{t.resources.costByCategory}</h3>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={barData} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis type="number" tick={{ fontSize: 10 }} stroke="#94a3b8" />
              <YAxis dataKey="name" type="category" tick={{ fontSize: 10 }} stroke="#94a3b8" width={100} />
              <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }} />
              <Bar dataKey="cost" fill="#f59e0b" radius={[0, 6, 6, 0]} name={`${t.resources.totalCost} (TND)`} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Filter + Table */}
      <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
        <div className="p-5 border-b border-gray-100 flex items-center justify-between flex-wrap gap-3">
          <h3 className="text-sm font-semibold text-gray-900">{t.resources.resourceDetail}</h3>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => {
                setFilter('');
                setPage(1);
              }}
              className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${!filter ? 'bg-amber-500 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
            >{t.common.all}</button>
            {Object.entries(TYPE_LABELS).map(([key, label]) => {
              const hasData = summary.some((s) => s.type === key && Number(s.count || 0) > 0);
              if (!hasData) return null;
              return (
                <button
                  key={key}
                  onClick={() => {
                    setFilter(key);
                    setPage(1);
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${filter === key ? 'bg-amber-500 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
                >{label}</button>
              );
            })}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500">{t.resources.typeName}</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500">{t.resources.name}</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500">{t.resources.quantity}</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500">{t.resources.unitCost}</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500">{t.resources.totalCost}</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500">{t.resources.date}</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500">{t.resources.notes}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {resources.map((r) => {
                const Icon = TYPE_ICONS[r.type] || Package;
                return (
                  <tr key={r.id} className="hover:bg-gray-50">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        <Icon className="w-4 h-4 text-amber-500" />
                        <span className="text-xs font-medium">{TYPE_LABELS[r.type]}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3 font-medium text-gray-900">{r.name}</td>
                    <td className="px-5 py-3 text-gray-600">{r.quantity} {r.unit}</td>
                    <td className="px-5 py-3 text-gray-500">{r.costPerUnit} TND</td>
                    <td className="px-5 py-3 font-semibold text-gray-900">{r.totalCost} TND</td>
                    <td className="px-5 py-3 text-gray-500">{new Date(r.appliedDate).toLocaleDateString(dateFmt)}</td>
                    <td className="px-5 py-3 text-gray-400 max-w-xs truncate">{r.notes || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-5 py-3 border-t border-gray-100 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 text-xs text-gray-500">
            <span>{t.resources.rowsPerPage || 'Rows per page'}:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="border border-gray-200 rounded-md px-2 py-1 text-xs text-gray-700"
            >
              {[10, 25, 50, 100].map((size) => (
                <option key={size} value={size}>{size}</option>
              ))}
            </select>
            <span>
              {t.resources.showingRange || 'Showing'} {startItem}-{endItem} / {totalEntries}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((prev) => Math.max(1, prev - 1))}
              disabled={!pagination.hasPrev}
              className="px-3 py-1 rounded-md text-xs font-medium border border-gray-200 text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {t.resources.previous || 'Previous'}
            </button>

            <span className="text-xs text-gray-600">
              {t.resources.pageLabel || 'Page'} {pagination.page} / {pagination.totalPages}
            </span>

            <button
              onClick={() => setPage((prev) => prev + 1)}
              disabled={!pagination.hasNext}
              className="px-3 py-1 rounded-md text-xs font-medium border border-gray-200 text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {t.resources.next || 'Next'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
