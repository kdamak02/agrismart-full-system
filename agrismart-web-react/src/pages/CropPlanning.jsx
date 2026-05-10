import { useEffect, useState } from 'react';
import {
  Sprout, Calendar, MapPin, Map, Table, PieChart,
  Layers, Eye, ChevronDown, Bug, Droplets, Leaf,
  ArrowRight, X,
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  Cell, RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
} from 'recharts';
import api from '../api/axios';
import useFarmStore from '../stores/farmStore';
import useLangStore from '../stores/langStore';
import useSimulationStore from '../stores/simulationStore';
import FieldMap from '../components/FieldMap';
import FieldHeatmap from '../components/FieldHeatmap';
import FieldDetailView from '../components/FieldDetailView';
import FieldCreationDrawer from '../components/FieldCreationDrawer';

/* ─── Static styles (never depend on translations) ───────── */
const STATUS_STYLES = {
  PLANNED: 'bg-blue-50 text-blue-700 ring-blue-200',
  IN_PROGRESS: 'bg-green-50 text-green-700 ring-green-200',
  COMPLETED: 'bg-gray-100 text-gray-600 ring-gray-200',
  CANCELLED: 'bg-red-50 text-red-700 ring-red-200',
};

const SEASON_COLORS = {
  spring: '#22c55e', summer: '#f59e0b', autumn: '#f97316',
  winter: '#3b82f6', annual: '#8b5cf6',
};

const OVERLAY_OPTIONS = ['default', 'ndvi', 'ndwi', 'status'];
const BASE_LAYER_OPTIONS = ['satellite', 'terrain', 'street'];

function normalizeFieldPolygon(rawPolygon) {
  if (!rawPolygon) return null;

  let parsed = rawPolygon;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch (_) {
      return null;
    }
  }

  if (!Array.isArray(parsed)) return null;

  // GeoJSON Polygon coordinates: [[[lng,lat], ...]]
  if (
    Array.isArray(parsed[0])
    && Array.isArray(parsed[0][0])
    && typeof parsed[0][0][0] === 'number'
  ) {
    return parsed[0]
      .filter((pt) => Array.isArray(pt) && pt.length >= 2)
      .map((pt) => [Number(pt[1]), Number(pt[0])]);
  }

  // Direct [ [lat,lng], ... ]
  if (Array.isArray(parsed[0]) && typeof parsed[0][0] === 'number') {
    return parsed
      .filter((pt) => Array.isArray(pt) && pt.length >= 2)
      .map((pt) => [Number(pt[0]), Number(pt[1])]);
  }

  return null;
}

export default function CropPlanning() {
  const [plans, setPlans] = useState([]);
  const [fields, setFields] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeView, setActiveView] = useState('map');
  const [overlay, setOverlay] = useState('ndvi');
  const [baseLayer, setBaseLayer] = useState('satellite');
  const [selectedFieldId, setSelectedFieldId] = useState(null);
  const [showOverlayMenu, setShowOverlayMenu] = useState(false);
  const [showLayerMenu, setShowLayerMenu] = useState(false);
  const [heatmapMode, setHeatmapMode] = useState('ndvi');
  const [showFieldDetail, setShowFieldDetail] = useState(false);
  const [predictions, setPredictions] = useState({});
  const [loadingFieldId, setLoadingFieldId] = useState(null); // Track which field is being predicted

  const { selectedFarm } = useFarmStore();
  const { t, lang } = useLangStore();
  const dateFmt = lang === 'fr' ? 'fr-FR' : 'en-GB';

  /* dynamic label maps */
  const STATUS_MAP = {
    PLANNED: { label: t.crops.planned, style: STATUS_STYLES.PLANNED },
    IN_PROGRESS: { label: t.crops.inProgress, style: STATUS_STYLES.IN_PROGRESS },
    COMPLETED: { label: t.crops.completed, style: STATUS_STYLES.COMPLETED },
    CANCELLED: { label: t.crops.cancelled, style: STATUS_STYLES.CANCELLED },
  };
  const SEASON_MAP = {
    Printemps: t.crops.spring, 'Été': t.crops.summer,
    Automne: t.crops.autumn, Hiver: t.crops.winter, Annuel: t.crops.annual,
  };
  const OVERLAY_LABELS = {
    default: t.crops.overlayDefault, ndvi: t.crops.overlayNDVI,
    ndwi: t.crops.overlayNDWI, status: t.crops.overlayStatus,
  };
  const BASE_LABELS = {
    satellite: t.crops.layerSatellite,
    terrain: t.crops.layerTerrain,
    street: t.crops.layerStreet,
  };

  /* ─── data ─────────────────────────────────────────────── */
  const { tick } = useSimulationStore();

  useEffect(() => { loadData(); }, [selectedFarm]);

  useEffect(() => { if (tick > 0) loadData(true); }, [tick]);

  const loadData = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const params = selectedFarm ? { farmId: selectedFarm.id } : {};
      const [plansRes, fieldsRes] = await Promise.all([
        api.get('/crops/plans', { params }),
        api.get('/crops/fields', { params }),
      ]);
      setPlans(plansRes.data);
      const normalizedFields = (fieldsRes.data || []).map((field) => ({
        ...field,
        polygon: normalizeFieldPolygon(field.polygon) || [],
      }));
      setFields(normalizedFields);
    } catch (err) {
      console.error(err);
    }
    if (!silent) setLoading(false);
  };

  /* ─── derived ──────────────────────────────────────────── */
  const selectedField = fields.find((f) => f.id === selectedFieldId);
  const selectedPrediction = selectedField ? predictions[selectedField.id] : null;
  const getDynamicMetric = (field, metric) => {
    const predicted = predictions[field.id];
    if (metric === 'ndvi') {
      return predicted?.ndvi_stats?.mean ?? field.ndvi ?? 0;
    }
    if (metric === 'ndwi') {
      return predicted?.ndwi_stats?.mean ?? field.ndwi ?? 0;
    }
    return 0;
  };
  const fieldPlans = selectedField
    ? plans.filter((p) => p.cropType === selectedField.cropType || p.fieldId === selectedField.id)
    : [];
  const fieldDiseases = selectedField?.diseaseDetections || [];

  const totalArea = fields.reduce((a, f) => a + f.area, 0);
  const avgNdvi = fields.length ? fields.reduce((a, f) => a + getDynamicMetric(f, 'ndvi'), 0) / fields.length : 0;
  const avgNdwi = fields.length ? fields.reduce((a, f) => a + getDynamicMetric(f, 'ndwi'), 0) / fields.length : 0;

  const yieldChart = plans.filter((p) => p.expectedYield).map((p) => ({
    name: p.cropType, yield: p.expectedYield, area: p.fieldArea,
  }));

  const radarData = fields.map((f) => ({
    name: f.name.replace('Parcelle ', ''),
    ndvi: +(getDynamicMetric(f, 'ndvi') * 100).toFixed(0),
    ndwi: +(getDynamicMetric(f, 'ndwi') * 100).toFixed(0),
    area: f.area,
  }));

  const statusLabel = (s) =>
    s === 'ACTIVE' ? t.crops.activeField :
    s === 'FALLOW' ? t.crops.fallowField :
    s === 'HARVESTED' ? t.crops.harvestedField : t.crops.preparingField;

  const statusClass = (s) =>
    s === 'ACTIVE' ? 'bg-green-50 text-green-700' :
    s === 'FALLOW' ? 'bg-amber-50 text-amber-700' :
    s === 'HARVESTED' ? 'bg-blue-50 text-blue-700' : 'bg-gray-50 text-gray-600';

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-green-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  /* ═══════════════════════════════════════════════════════════
     RENDER
     ═══════════════════════════════════════════════════════════ */
  
  // Handle new field creation
  const handleFieldCreated = (newField) => {
    console.log('[CropPlanning] New field created:', newField);
    // Add new field to the fields list
    setFields([...fields, newField]);
    // Select the newly created field
    setSelectedFieldId(newField.id);
  };

  return (
    <div className="space-y-4">
      {/* ── Header ───────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t.crops.title}</h1>
          <p className="text-sm text-gray-500 mt-1">{t.crops.subtitle}</p>
        </div>

        {/* View switcher */}
        <div className="flex items-center bg-gray-100 rounded-xl p-1 gap-0.5">
          {[
            { key: 'map', icon: Map, label: t.crops.mapView },
            { key: 'table', icon: Table, label: t.crops.tableView },
            { key: 'charts', icon: PieChart, label: t.crops.chartsView },
          ].map(({ key, icon: Icon, label }) => (
            <button
              key={key}
              onClick={() => setActiveView(key)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-all ${
                activeView === key
                  ? 'bg-white text-green-700 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Summary stats ────────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: t.crops.fieldsCount, value: fields.length, icon: MapPin, bg: 'bg-green-50', fg: 'text-green-600' },
          { label: t.crops.totalArea, value: `${totalArea.toFixed(1)} ha`, icon: Layers, bg: 'bg-blue-50', fg: 'text-blue-600' },
          { label: t.crops.avgNdvi, value: avgNdvi.toFixed(2), icon: Leaf, bg: 'bg-emerald-50', fg: 'text-emerald-600' },
          { label: t.crops.avgNdwi, value: avgNdwi.toFixed(2), icon: Droplets, bg: 'bg-cyan-50', fg: 'text-cyan-600' },
        ].map((s, i) => (
          <div key={i} className="bg-white rounded-xl border border-gray-100 p-4 flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl ${s.bg} flex items-center justify-center`}>
              <s.icon className={`w-5 h-5 ${s.fg}`} />
            </div>
            <div>
              <p className="text-lg font-bold text-gray-900">{s.value}</p>
              <p className="text-xs text-gray-500">{s.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* ═════════════════════════════════════════════════════════
         MAP VIEW
         ═════════════════════════════════════════════════════════ */}
      {activeView === 'map' && (
        <div className="grid grid-cols-1 xl:grid-cols-4 gap-4">
          {/* ── Left: map + toolbar ─────────────────────────── */}
          <div className="xl:col-span-3 space-y-3">
            {showFieldDetail && selectedField ? (
              <FieldDetailView
                field={selectedField}
                predictions={predictions[selectedField?.id]}
                isLoading={loadingFieldId === selectedField?.id}
                onClose={() => setShowFieldDetail(false)}
                t={t}
              />
            ) : (
            <>
            {/* Toolbar */}
            <div className="bg-white rounded-xl border border-gray-100 p-3 flex flex-wrap items-center gap-2">
              {/* Overlay dropdown */}
              <span className="text-xs font-semibold text-gray-700 flex items-center gap-1">
                <Eye className="w-3.5 h-3.5" /> {t.crops.mapOverlay}:
              </span>
              <div className="relative">
                <button
                  onClick={() => { setShowOverlayMenu(!showOverlayMenu); setShowLayerMenu(false); }}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-50 hover:bg-gray-100 rounded-lg text-xs font-medium text-gray-700 border border-gray-200 transition"
                >
                  {OVERLAY_LABELS[overlay]} <ChevronDown className="w-3 h-3" />
                </button>
                {showOverlayMenu && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setShowOverlayMenu(false)} />
                    <div className="absolute top-full left-0 mt-1 bg-white rounded-lg shadow-xl border border-gray-200 py-1 z-50 min-w-[170px]">
                      {OVERLAY_OPTIONS.map((o) => (
                        <button
                          key={o}
                          onClick={() => { setOverlay(o); setShowOverlayMenu(false); }}
                          className={`w-full text-left px-3 py-2 text-xs hover:bg-gray-50 transition ${overlay === o ? 'bg-green-50 text-green-700 font-semibold' : 'text-gray-600'}`}
                        >
                          {OVERLAY_LABELS[o]}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>

              <div className="w-px h-5 bg-gray-200 mx-1" />

              {/* Base layer dropdown */}
              <span className="text-xs font-semibold text-gray-700 flex items-center gap-1">
                <Layers className="w-3.5 h-3.5" /> {t.crops.mapLayers}:
              </span>
              <div className="relative">
                <button
                  onClick={() => { setShowLayerMenu(!showLayerMenu); setShowOverlayMenu(false); }}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-50 hover:bg-gray-100 rounded-lg text-xs font-medium text-gray-700 border border-gray-200 transition"
                >
                  {BASE_LABELS[baseLayer]} <ChevronDown className="w-3 h-3" />
                </button>
                {showLayerMenu && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setShowLayerMenu(false)} />
                    <div className="absolute top-full left-0 mt-1 bg-white rounded-lg shadow-xl border border-gray-200 py-1 z-50 min-w-[140px]">
                      {BASE_LAYER_OPTIONS.map((l) => (
                        <button
                          key={l}
                          onClick={() => { setBaseLayer(l); setShowLayerMenu(false); }}
                          className={`w-full text-left px-3 py-2 text-xs hover:bg-gray-50 transition ${baseLayer === l ? 'bg-green-50 text-green-700 font-semibold' : 'text-gray-600'}`}
                        >
                          {BASE_LABELS[l]}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* Quick field chips */}
              <div className="w-px h-5 bg-gray-200 mx-1 hidden lg:block" />
              <div className="hidden lg:flex items-center gap-1 overflow-x-auto">
                {fields.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setSelectedFieldId(selectedFieldId === f.id ? null : f.id)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-medium whitespace-nowrap transition border ${
                      selectedFieldId === f.id
                        ? 'bg-green-50 text-green-700 border-green-200'
                        : 'bg-white text-gray-500 border-gray-100 hover:border-gray-200'
                    }`}
                  >
                    {f.name.replace('Parcelle ', '')}
                  </button>
                ))}
              </div>
            </div>

            {/* The Map */}
            <div className="h-[520px] rounded-xl overflow-hidden">
              <FieldMap
                fields={fields}
                overlay={overlay}
                baseLayer={baseLayer}
                selectedFieldId={selectedFieldId}
                onSelectField={(id) => setSelectedFieldId(selectedFieldId === id ? null : id)}
                predictions={predictions}
                onPredictionsUpdate={setPredictions}
                onLoadingChange={setLoadingFieldId}
                t={t}
              />
            </div>
            </>
            )}
          </div>

          {/* ── Right: detail panel ─────────────────────────── */}
          <div className="xl:col-span-1 space-y-3">
            {selectedField ? (
              <>
                {/* Field info */}
                <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
                  <div className="p-4 border-b border-gray-50 flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-gray-900">{selectedField.name}</h3>
                      <p className="text-xs text-gray-500 mt-0.5">{selectedField.cropType || t.crops.notAssigned} · {selectedField.area} ha</p>
                    </div>
                    <button onClick={() => setSelectedFieldId(null)} className="p-1 hover:bg-gray-100 rounded-lg transition">
                      <X className="w-3.5 h-3.5 text-gray-400" />
                    </button>
                  </div>
                  <div className="p-4 space-y-3">
                    {/* NDVI / NDWI bars */}
                    <div className="grid grid-cols-2 gap-2">
                      <div className="bg-green-50 rounded-lg p-2.5 text-center">
                        <p className="text-[10px] text-green-600 font-medium">NDVI</p>
                        <p className="text-lg font-bold text-green-700">{selectedPrediction?.ndvi_stats?.mean?.toFixed(2) || selectedField.ndvi?.toFixed(2) || '—'}</p>
                        <div className="w-full h-1.5 bg-green-100 rounded-full mt-1">
                          <div className="h-full bg-green-500 rounded-full" style={{ width: `${((selectedPrediction?.ndvi_stats?.mean ?? selectedField.ndvi ?? 0) * 100)}%` }} />
                        </div>
                      </div>
                      <div className="bg-blue-50 rounded-lg p-2.5 text-center">
                        <p className="text-[10px] text-blue-600 font-medium">NDWI</p>
                        <p className="text-lg font-bold text-blue-700">{selectedPrediction?.ndwi_stats?.mean?.toFixed(2) || selectedField.ndwi?.toFixed(2) || '—'}</p>
                        <div className="w-full h-1.5 bg-blue-100 rounded-full mt-1">
                          <div className="h-full bg-blue-500 rounded-full" style={{ width: `${((selectedPrediction?.ndwi_stats?.mean ?? selectedField.ndwi ?? 0) * 100)}%` }} />
                        </div>
                      </div>
                    </div>
                    {/* Metadata */}
                    <div className="space-y-2">
                      <div className="flex justify-between text-xs">
                        <span className="text-gray-500">{t.crops.soilType}</span>
                        <span className="text-gray-800 font-medium">{selectedField.soilType}</span>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span className="text-gray-500">{t.crops.status}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${statusClass(selectedField.status)}`}>
                          {statusLabel(selectedField.status)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Heatmap */}
                <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
                  <div className="p-3 border-b border-gray-50 flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-gray-700 flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5 text-amber-500" />
                      {t.crops.heatmapTitle}
                    </h4>
                    <div className="flex items-center bg-gray-100 rounded-lg p-0.5">
                      <button
                        onClick={() => setHeatmapMode('ndvi')}
                        className={`px-2 py-1 rounded-md text-[10px] font-semibold transition-all ${
                          heatmapMode === 'ndvi'
                            ? 'bg-white text-green-700 shadow-sm'
                            : 'text-gray-500 hover:text-gray-700'
                        }`}
                      >
                        NDVI
                      </button>
                      <button
                        onClick={() => setHeatmapMode('ndwi')}
                        className={`px-2 py-1 rounded-md text-[10px] font-semibold transition-all ${
                          heatmapMode === 'ndwi'
                            ? 'bg-white text-blue-700 shadow-sm'
                            : 'text-gray-500 hover:text-gray-700'
                        }`}
                      >
                        NDWI
                      </button>
                    </div>
                  </div>
                  <div
                    className="p-3 cursor-pointer group/hm relative"
                    onClick={() => setShowFieldDetail(true)}
                    title={t.crops.clickToExpand || 'Click to expand'}
                  >
                    <FieldHeatmap field={selectedField} mode={heatmapMode} predictions={predictions[selectedField?.id]} isLoading={loadingFieldId === selectedField?.id} t={t} />
                    <div className="absolute inset-0 m-3 rounded-lg bg-black/0 group-hover/hm:bg-black/10 transition-all flex items-center justify-center opacity-0 group-hover/hm:opacity-100">
                      <span className="bg-white/90 text-gray-700 text-[10px] font-semibold px-3 py-1.5 rounded-lg shadow-sm flex items-center gap-1">
                        <Eye className="w-3 h-3" /> {t.crops.clickToExpand || 'Click to expand'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Crop plan */}
                <div className="bg-white rounded-xl border border-gray-100 p-4">
                  <h4 className="text-xs font-semibold text-gray-700 mb-3 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-green-600" /> {t.crops.activePlan}
                  </h4>
                  {fieldPlans.length > 0 ? (
                    <div className="space-y-2.5">
                      {fieldPlans.slice(0, 2).map((p) => (
                        <div key={p.id} className="bg-gray-50 rounded-lg p-3 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-gray-800">{p.cropType}</span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ring-1 ${STATUS_MAP[p.status]?.style}`}>
                              {STATUS_MAP[p.status]?.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 text-[10px] text-gray-500">
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-medium" style={{
                              backgroundColor: `${SEASON_COLORS[p.season?.toLowerCase()] || '#6b7280'}20`,
                              color: SEASON_COLORS[p.season?.toLowerCase()] || '#6b7280',
                            }}>
                              {SEASON_MAP[p.season] || p.season}
                            </span>
                            <span>·</span><span>{p.year}</span>
                          </div>
                          {p.expectedYield && (
                            <div className="text-[10px] text-gray-500">
                              <span className="text-gray-400">{t.crops.yieldTarget}:</span>{' '}
                              <span className="font-medium text-gray-700">{p.expectedYield} t</span>
                            </div>
                          )}
                          {p.plantingDate && p.harvestDate && (
                            <div className="text-[10px] text-gray-500">
                              <span className="text-gray-400">{t.crops.plantingWindow}:</span>{' '}
                              <span className="font-medium text-gray-700">
                                {new Date(p.plantingDate).toLocaleDateString(dateFmt, { month: 'short', day: 'numeric' })}
                                {' → '}
                                {new Date(p.harvestDate).toLocaleDateString(dateFmt, { month: 'short', day: 'numeric' })}
                              </span>
                            </div>
                          )}
                          {p.notes && <p className="text-[10px] text-gray-400 italic mt-1">{t.crops.notes}: {p.notes}</p>}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-gray-400 italic">{t.crops.noPlanThisYear}</p>
                  )}
                </div>

                {/* Diseases */}
                <div className="bg-white rounded-xl border border-gray-100 p-4">
                  <h4 className="text-xs font-semibold text-gray-700 mb-3 flex items-center gap-1.5">
                    <Bug className="w-3.5 h-3.5 text-red-500" /> {t.crops.diseaseAlert}
                  </h4>
                  {fieldDiseases.length > 0 ? (
                    <div className="space-y-2">
                      {fieldDiseases.map((d) => (
                        <div key={d.id} className="bg-red-50/50 rounded-lg p-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-medium text-red-700">{d.diseaseName}</span>
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-medium ${
                              d.severity === 'HIGH' || d.severity === 'CRITICAL' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
                            }`}>{d.severity}</span>
                          </div>
                          <p className="text-[10px] text-gray-500 mt-1">{t.crops.confidence}: {d.confidence}%</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-gray-400 italic flex items-center gap-1">
                      <span className="text-green-500">✓</span> {t.crops.noDiseases}
                    </p>
                  )}
                </div>
              </>
            ) : (
              <div className="bg-white rounded-xl border border-gray-100 p-6 flex flex-col items-center justify-center text-center h-72">
                <div className="w-14 h-14 bg-green-50 rounded-2xl flex items-center justify-center mb-4">
                  <MapPin className="w-7 h-7 text-green-400" />
                </div>
                <p className="text-sm text-gray-500">{t.crops.selectField}</p>
              </div>
            )}

            {/* Compact field list */}
            <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
              <div className="p-3 border-b border-gray-50">
                <h4 className="text-xs font-semibold text-gray-700">{t.crops.fieldsSatellite}</h4>
              </div>
              <div className="divide-y divide-gray-50 max-h-52 overflow-y-auto">
                {fields.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setSelectedFieldId(selectedFieldId === f.id ? null : f.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-gray-50 transition ${
                      selectedFieldId === f.id ? 'bg-green-50/50' : ''
                    }`}
                  >
                    <div className="w-3 h-3 rounded-sm flex-shrink-0" style={{ backgroundColor: f.color || '#22c55e' }} />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-gray-800 truncate">{f.name}</p>
                      <p className="text-[10px] text-gray-400">{f.cropType || '—'} · {f.area} ha</p>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className="text-[10px] text-green-600 font-medium">{getDynamicMetric(f, 'ndvi').toFixed(2)}</p>
                      <p className="text-[9px] text-gray-400">NDVI</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═════════════════════════════════════════════════════════
         TABLE VIEW
         ═════════════════════════════════════════════════════════ */}
      {activeView === 'table' && (
        <div className="space-y-4">
          {/* Field cards */}
          <div>
            <h2 className="text-sm font-semibold text-gray-700 mb-3">{t.crops.fieldsSatellite}</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {fields.map((f) => (
                <div
                  key={f.id}
                  onClick={() => { setSelectedFieldId(f.id); setActiveView('map'); }}
                  className="bg-white rounded-xl border border-gray-100 p-5 hover:shadow-lg transition-all cursor-pointer group"
                >
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ backgroundColor: `${f.color || '#22c55e'}20` }}>
                      <MapPin className="w-5 h-5" style={{ color: f.color || '#22c55e' }} />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-gray-900 group-hover:text-green-700 transition">{f.name}</h3>
                      <p className="text-xs text-gray-400">{f.cropType || t.crops.notAssigned} — {f.area} ha — {f.soilType}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-green-50 rounded-lg p-3 text-center">
                      <p className="text-xs text-green-600 font-medium">NDVI</p>
                      <p className="text-xl font-bold text-green-700">{f.ndvi?.toFixed(2) || '—'}</p>
                      <p className="text-[10px] text-green-500">{t.crops.vegetationHealth}</p>
                    </div>
                    <div className="bg-blue-50 rounded-lg p-3 text-center">
                      <p className="text-xs text-blue-600 font-medium">NDWI</p>
                      <p className="text-xl font-bold text-blue-700">{f.ndwi?.toFixed(2) || '—'}</p>
                      <p className="text-[10px] text-blue-500">{t.crops.waterContent}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between">
                    <span className={`px-2 py-1 rounded-lg text-xs font-medium ${statusClass(f.status)}`}>
                      {statusLabel(f.status)}
                    </span>
                    <span className="text-[10px] text-green-600 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition">
                      {t.crops.mapView} <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Plans table */}
          <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
            <div className="p-5 border-b border-gray-100">
              <h3 className="text-sm font-semibold text-gray-900">{t.crops.cropPlans} {new Date().getFullYear()}</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-5 py-3 text-left text-xs font-medium text-gray-500">{t.crops.crop}</th>
                    <th className="px-5 py-3 text-left text-xs font-medium text-gray-500">{t.crops.season}</th>
                    <th className="px-5 py-3 text-left text-xs font-medium text-gray-500">{t.crops.area}</th>
                    <th className="px-5 py-3 text-left text-xs font-medium text-gray-500">{t.crops.expectedYieldCol}</th>
                    <th className="px-5 py-3 text-left text-xs font-medium text-gray-500">{t.crops.planting}</th>
                    <th className="px-5 py-3 text-left text-xs font-medium text-gray-500">{t.crops.harvest}</th>
                    <th className="px-5 py-3 text-left text-xs font-medium text-gray-500">{t.crops.status}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {plans.map((p) => (
                    <tr key={p.id} className="hover:bg-gray-50">
                      <td className="px-5 py-3 font-medium text-gray-900">
                        <div className="flex items-center gap-2">
                          <Sprout className="w-4 h-4 text-green-500" /> {p.cropType}
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <span className="px-2 py-0.5 rounded-full text-xs font-medium" style={{
                          backgroundColor: `${SEASON_COLORS[p.season?.toLowerCase()] || '#6b7280'}20`,
                          color: SEASON_COLORS[p.season?.toLowerCase()] || '#6b7280',
                        }}>
                          {SEASON_MAP[p.season] || p.season}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-gray-600">{p.fieldArea} ha</td>
                      <td className="px-5 py-3 text-gray-800 font-medium">{p.expectedYield ? `${p.expectedYield} t` : '—'}</td>
                      <td className="px-5 py-3 text-gray-500">{p.plantingDate ? new Date(p.plantingDate).toLocaleDateString(dateFmt) : '—'}</td>
                      <td className="px-5 py-3 text-gray-500">{p.harvestDate ? new Date(p.harvestDate).toLocaleDateString(dateFmt) : '—'}</td>
                      <td className="px-5 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_MAP[p.status]?.style}`}>
                          {STATUS_MAP[p.status]?.label}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ═════════════════════════════════════════════════════════
         CHARTS VIEW
         ═════════════════════════════════════════════════════════ */}
      {activeView === 'charts' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Yield bar chart */}
          {yieldChart.length > 0 && (
            <div className="bg-white rounded-xl border border-gray-100 p-5">
              <h3 className="text-sm font-semibold text-gray-900 mb-4">{t.crops.expectedYield}</h3>
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={yieldChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                  <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" />
                  <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }} />
                  <Bar dataKey="yield" fill="#22c55e" radius={[6, 6, 0, 0]} name={t.crops.yieldT}>
                    {yieldChart.map((_, i) => (
                      <Cell key={i} fill={['#22c55e', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'][i % 6]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Radar chart */}
          {radarData.length > 0 && (
            <div className="bg-white rounded-xl border border-gray-100 p-5">
              <h3 className="text-sm font-semibold text-gray-900 mb-4">NDVI / NDWI — {t.crops.fieldsSatellite}</h3>
              <ResponsiveContainer width="100%" height={280}>
                <RadarChart data={radarData}>
                  <PolarGrid stroke="#e2e8f0" />
                  <PolarAngleAxis dataKey="name" tick={{ fontSize: 10 }} stroke="#94a3b8" />
                  <PolarRadiusAxis tick={{ fontSize: 9 }} domain={[0, 100]} stroke="#cbd5e1" />
                  <Radar name="NDVI" dataKey="ndvi" stroke="#22c55e" fill="#22c55e" fillOpacity={0.25} />
                  <Radar name="NDWI" dataKey="ndwi" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.2} />
                  <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Health / Water horizontal bars */}
          <div className="bg-white rounded-xl border border-gray-100 p-5 lg:col-span-2">
            <h3 className="text-sm font-semibold text-gray-900 mb-4">{t.crops.vegetationHealth} &amp; {t.crops.waterContent}</h3>
            <div className="space-y-3">
              {fields.map((f) => (
                <div key={f.id} className="flex items-center gap-3">
                  <div className="w-32 text-xs font-medium text-gray-700 truncate">{f.name.replace('Parcelle ', '')}</div>
                  <div className="flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-green-600 w-8">NDVI</span>
                      <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                        <div className="h-full bg-gradient-to-r from-green-300 to-green-600 rounded-full transition-all" style={{ width: `${(f.ndvi || 0) * 100}%` }} />
                      </div>
                      <span className="text-[10px] text-gray-500 w-8 text-right">{f.ndvi?.toFixed(2)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-blue-600 w-8">NDWI</span>
                      <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                        <div className="h-full bg-gradient-to-r from-blue-300 to-blue-600 rounded-full transition-all" style={{ width: `${(f.ndwi || 0) * 100}%` }} />
                      </div>
                      <span className="text-[10px] text-gray-500 w-8 text-right">{f.ndwi?.toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Field Creation Drawer */}
      <FieldCreationDrawer
        farmId={selectedFarm?.id}
        onFieldCreated={handleFieldCreated}
        t={t}
      />
    </div>
  );
}
