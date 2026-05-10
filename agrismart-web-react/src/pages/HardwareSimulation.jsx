import { useEffect, useState, useRef, useCallback } from 'react';
import {
  Cpu, Power, PowerOff, Droplets, Thermometer, Wind, Sun, CloudRain,
  Gauge, Activity, Wifi, WifiOff, Battery, BatteryLow, BatteryWarning,
  Zap, RotateCcw, Play, Square, CircleDot, Settings, ArrowRight,
  Waves, FlaskConical, Timer, TrendingUp, TrendingDown, Minus,
  CheckCircle2, AlertTriangle, XCircle, Radio,
} from 'lucide-react';
import api from '../api/axios';
import useLangStore from '../stores/langStore';
import useSimulationStore from '../stores/simulationStore';

/* ═══════════════════════════════════════════════════════
   SENSOR TYPE CONFIG — icons, colors, labels
   ═══════════════════════════════════════════════════════ */
const SENSOR_META = {
  SOIL_MOISTURE: { icon: Droplets, color: 'blue', label: 'Soil Moisture', emoji: '💧' },
  TEMPERATURE:   { icon: Thermometer, color: 'red', label: 'Temperature', emoji: '🌡️' },
  HUMIDITY:      { icon: Wind, color: 'cyan', label: 'Humidity', emoji: '💨' },
  RAINFALL:      { icon: CloudRain, color: 'indigo', label: 'Rainfall', emoji: '🌧️' },
  WIND_SPEED:    { icon: Wind, color: 'teal', label: 'Wind Speed', emoji: '🌬️' },
  SOIL_PH:       { icon: FlaskConical, color: 'purple', label: 'Soil pH', emoji: '🧪' },
  LIGHT:         { icon: Sun, color: 'amber', label: 'Light', emoji: '☀️' },
};

const STATUS_COLORS = {
  ACTIVE: 'bg-green-500', IDLE: 'bg-gray-400', SCHEDULED: 'bg-blue-500', MAINTENANCE: 'bg-amber-500',
};

/* ═══════════════════════════════════════════════════════
   ANIMATED DATA PIPE — SVG flowing dots
   ═══════════════════════════════════════════════════════ */
function DataPipe({ x1, y1, x2, y2, active, color = '#3b82f6' }) {
  const id = `pipe-${x1}-${y1}-${x2}-${y2}`;
  return (
    <g>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={active ? color : '#d1d5db'} strokeWidth="3" strokeDasharray={active ? '8 4' : '0'} strokeLinecap="round">
        {active && <animate attributeName="stroke-dashoffset" values="24;0" dur="0.8s" repeatCount="indefinite" />}
      </line>
      {active && (
        <circle r="4" fill={color}>
          <animateMotion dur="1.5s" repeatCount="indefinite" path={`M${x1},${y1} L${x2},${y2}`} />
        </circle>
      )}
    </g>
  );
}

/* ═══════════════════════════════════════════════════════
   ARCHITECTURE NODE — SVG box with icon
   ═══════════════════════════════════════════════════════ */
function ArchNode({ x, y, w, h, label, sublabel, color, active, pulse, children }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx="12" ry="12"
        fill={active ? color : '#f3f4f6'} stroke={active ? color : '#d1d5db'} strokeWidth="2"
        opacity={active ? 1 : 0.6}
      />
      {pulse && active && (
        <rect x={x} y={y} width={w} height={h} rx="12" ry="12"
          fill="none" stroke={color} strokeWidth="2" opacity="0.4">
          <animate attributeName="opacity" values="0.4;0;0.4" dur="2s" repeatCount="indefinite" />
          <animate attributeName="stroke-width" values="2;6;2" dur="2s" repeatCount="indefinite" />
        </rect>
      )}
      <text x={x + w / 2} y={y + h / 2 - 6} textAnchor="middle" fill={active ? 'white' : '#6b7280'} fontSize="11" fontWeight="bold">{label}</text>
      {sublabel && <text x={x + w / 2} y={y + h / 2 + 10} textAnchor="middle" fill={active ? 'rgba(255,255,255,0.8)' : '#9ca3af'} fontSize="9">{sublabel}</text>}
      {children}
    </g>
  );
}

/* ═══════════════════════════════════════════════════════
   MINI GAUGE — circular progress
   ═══════════════════════════════════════════════════════ */
function MiniGauge({ value, max, size = 40, color = '#3b82f6', label }) {
  const pct = Math.min(value / max, 1);
  const r = (size - 6) / 2;
  const circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - pct);
  return (
    <div className="flex flex-col items-center">
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e5e7eb" strokeWidth="4" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="4"
          strokeDasharray={circumference} strokeDashoffset={offset} strokeLinecap="round"
          className="transition-all duration-700" />
      </svg>
      <span className="text-[10px] text-gray-500 mt-0.5">{label}</span>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   SENSOR CARD — live reading with trend
   ═══════════════════════════════════════════════════════ */
function SensorCard({ sensor, prevValue }) {
  const meta = SENSOR_META[sensor.type] || SENSOR_META.TEMPERATURE;
  const Icon = meta.icon;
  const diff = prevValue != null ? sensor.value - prevValue : 0;
  const TrendIcon = diff > 0.5 ? TrendingUp : diff < -0.5 ? TrendingDown : Minus;
  const trendColor = diff > 0.5 ? 'text-red-500' : diff < -0.5 ? 'text-blue-500' : 'text-gray-400';

  const batteryIcon = sensor.batteryLevel > 50 ? Battery : sensor.batteryLevel > 20 ? BatteryWarning : BatteryLow;
  const BattIcon = batteryIcon;

  return (
    <div className={`bg-white rounded-xl border p-3 transition-all duration-500 ${sensor.isOnline ? 'border-gray-100 shadow-sm hover:shadow-md' : 'border-red-200 opacity-60'}`}>
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center bg-${meta.color}-100`}>
            <Icon className={`w-4 h-4 text-${meta.color}-600`} />
          </div>
          <div>
            <p className="text-xs font-semibold text-gray-800 truncate max-w-[100px]">{sensor.name}</p>
            <p className="text-[10px] text-gray-400">{meta.label}</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {sensor.isOnline
            ? <Wifi className="w-3 h-3 text-green-500" />
            : <WifiOff className="w-3 h-3 text-red-400" />
          }
          <BattIcon className={`w-3 h-3 ${sensor.batteryLevel > 50 ? 'text-green-500' : sensor.batteryLevel > 20 ? 'text-amber-500' : 'text-red-500'}`} />
        </div>
      </div>
      <div className="flex items-end justify-between">
        <div>
          <span className="text-2xl font-bold text-gray-900">{sensor.value}</span>
          <span className="text-xs text-gray-500 ml-1">{sensor.unit}</span>
        </div>
        <div className={`flex items-center gap-0.5 ${trendColor}`}>
          <TrendIcon className="w-3 h-3" />
          <span className="text-[10px] font-medium">{diff > 0 ? '+' : ''}{diff.toFixed(1)}</span>
        </div>
      </div>
      <div className="flex items-center justify-between mt-2">
        <span className="text-[10px] text-gray-400">
          {new Date(sensor.lastReading).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
        </span>
        <span className="text-[10px] text-gray-400">{sensor.batteryLevel.toFixed(0)}%</span>
      </div>
      {/* Mini value bar */}
      <div className="mt-1.5 h-1 bg-gray-100 rounded-full overflow-hidden">
        <div className={`h-full bg-${meta.color}-500 rounded-full transition-all duration-700`}
          style={{ width: `${Math.min(100, (sensor.value / (sensor.type === 'LIGHT' ? 1200 : sensor.type === 'WIND_SPEED' ? 40 : 100)) * 100)}%` }} />
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   ZONE STATUS CARD
   ═══════════════════════════════════════════════════════ */
function ZoneCard({ zone, t: tr }) {
  const isActive = zone.status === 'ACTIVE';
  return (
    <div className={`rounded-xl border p-3 transition-all ${isActive ? 'bg-blue-50 border-blue-200 shadow-md shadow-blue-100' : 'bg-white border-gray-100'}`}>
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <div className={`w-3 h-3 rounded-full ${STATUS_COLORS[zone.status] || 'bg-gray-400'} ${isActive ? 'animate-pulse' : ''}`} />
          <span className="text-sm font-bold text-gray-800">{zone.name}</span>
        </div>
        <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${isActive ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
          {zone.status}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div>
          <p className="text-lg font-bold text-blue-600">{zone.soilMoisture.toFixed(1)}%</p>
          <p className="text-[10px] text-gray-400">{tr.hardware?.moisture || 'Moisture'}</p>
        </div>
        <div>
          <p className="text-lg font-bold text-green-600">{zone.targetMoisture}%</p>
          <p className="text-[10px] text-gray-400">{tr.hardware?.target || 'Target'}</p>
        </div>
        <div>
          <p className="text-lg font-bold text-cyan-600">{zone.waterUsageToday.toFixed(1)}L</p>
          <p className="text-[10px] text-gray-400">{tr.hardware?.waterUsed || 'Water'}</p>
        </div>
      </div>
      <div className="flex items-center justify-between mt-2 text-[10px]">
        <span className="text-gray-400">{zone.cropType} · {zone.area} ha</span>
        <span className={`flex items-center gap-1 ${zone.isAutoMode ? 'text-green-600' : 'text-amber-600'}`}>
          {zone.isAutoMode ? <Zap className="w-3 h-3" /> : <Settings className="w-3 h-3" />}
          {zone.isAutoMode ? 'Auto' : 'Manual'}
        </span>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   EVENT LOG ENTRY
   ═══════════════════════════════════════════════════════ */
function LogEntry({ log }) {
  return (
    <div className="flex items-start gap-2 py-1.5 border-b border-gray-50 last:border-0">
      <div className="w-1.5 h-1.5 rounded-full bg-blue-400 mt-1.5 flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-[11px] text-gray-700 truncate">{log.text}</p>
        <p className="text-[10px] text-gray-400">{log.time}</p>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   MAIN HARDWARE SIMULATION PAGE
   ═══════════════════════════════════════════════════════ */
export default function HardwareSimulation() {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sensors, setSensors] = useState([]);
  const [zones, setZones] = useState([]);
  const [tickCount, setTickCount] = useState(0);
  const [eventLogs, setEventLogs] = useState([]);

  const prevValuesRef = useRef({});
  const eventSourceRef = useRef(null);
  const { t } = useLangStore();
  const running = useSimulationStore((state) => state.running);
  const simLoading = useSimulationStore((state) => state.loading);
  const startSim = useSimulationStore((state) => state.start);
  const stopSim = useSimulationStore((state) => state.stop);
  const tr = t;

  // Load initial status
  const loadStatus = useCallback(async () => {
    try {
      const res = await api.get('/hardware/status');
      setStatus(res.data);
      setSensors(res.data.sensors || []);
      setZones(res.data.zones || []);
    } catch (err) {
      console.error('Failed to load hardware status:', err);
    }
    setLoading(false);
  }, []);

  useEffect(() => { loadStatus(); }, [loadStatus]);

  // SSE connection for real-time updates
  const connectSSE = useCallback(() => {
    if (eventSourceRef.current) eventSourceRef.current.close();

    const token = localStorage.getItem('agrismart_token');
    // EventSource doesn't support custom headers, so we use fetch-based SSE
    const url = `/api/hardware/events`;

    const fetchSSE = async () => {
      try {
        const response = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n\n');
          buffer = lines.pop() || '';

          for (const chunk of lines) {
            const dataLine = chunk.split('\n').find((l) => l.startsWith('data: '));
            if (!dataLine) continue;
            try {
              const data = JSON.parse(dataLine.slice(6));
              if (data.type === 'stopped') {
                addLog('⏹️ Simulation stopped');
                continue;
              }
              if (data.type === 'connected') {
                addLog('📡 SSE connected');
                continue;
              }
              if (data.sensors) {
                // Save previous values for trend arrows
                setSensors((prev) => {
                  const prevMap = {};
                  prev.forEach((s) => { prevMap[s.id] = s.value; });
                  prevValuesRef.current = prevMap;
                  return data.sensors;
                });
              }
              if (data.zones) setZones(data.zones);
              setTickCount((c) => c + 1);

              // Auto-irrigation log
              if (data.zones) {
                data.zones.forEach((z) => {
                  if (z.status === 'ACTIVE') addLog(`🚿 ${z.name} — irrigation active (moisture: ${z.soilMoisture.toFixed(1)}%)`);
                });
              }
              addLog(`📊 Tick — ${data.sensors?.length || 0} sensors updated`);
            } catch (_) {}
          }
        }
      } catch (err) {
        console.warn('SSE connection error:', err.message);
        // Retry after 3s
        setTimeout(fetchSSE, 3000);
      }
    };

    fetchSSE();
    // Store a close function
    eventSourceRef.current = { close: () => {} };
  }, []);

  useEffect(() => {
    if (running) connectSSE();
    return () => eventSourceRef.current?.close();
  }, [running, connectSSE]);

  const addLog = (text) => {
    setEventLogs((prev) => [
      { text, time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) },
      ...prev.slice(0, 49),
    ]);
  };

  const startSimulation = async () => {
    await startSim();
    addLog('▶️ Simulation started');
    await loadStatus();
  };

  const stopSimulation = async () => {
    await stopSim();
    addLog('⏹️ Simulation stopped');
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-green-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const activeSensors = sensors.filter((s) => s.isOnline).length;
  const activeZones = zones.filter((z) => z.status === 'ACTIVE').length;
  const avgMoisture = zones.length ? (zones.reduce((s, z) => s + z.soilMoisture, 0) / zones.length).toFixed(1) : '—';

  return (
    <div className="space-y-4">
      {/* ═══ Header ═══ */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 bg-gradient-to-br from-green-500 to-emerald-600 rounded-2xl flex items-center justify-center shadow-lg shadow-green-500/25">
            <Cpu className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
              {tr.hardware?.title || 'Hardware Simulation'}
              <span className={`text-[9px] px-2 py-0.5 rounded-full font-bold tracking-wide ${running ? 'bg-green-100 text-green-700 animate-pulse' : 'bg-gray-100 text-gray-500'}`}>
                {running ? (tr.hardware?.liveTag || '● LIVE') : (tr.hardware?.offlineTag || '○ OFFLINE')}
              </span>
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              {tr.hardware?.subtitle || 'IoT Irrigation Sensor Architecture · Real-time Data Simulation'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {running ? (
            <button onClick={stopSimulation} disabled={simLoading}
              className="flex items-center gap-2 px-4 py-2.5 bg-red-600 text-white rounded-xl text-sm font-semibold hover:bg-red-700 cursor-pointer disabled:opacity-50 shadow-lg shadow-red-500/20 transition">
              {simLoading ? <RotateCcw className="w-4 h-4 animate-spin" /> : <Square className="w-4 h-4" />}
              {tr.hardware?.stop || 'Stop Simulation'}
            </button>
          ) : (
            <button onClick={startSimulation} disabled={simLoading}
              className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-green-600 to-emerald-600 text-white rounded-xl text-sm font-semibold hover:from-green-700 hover:to-emerald-700 cursor-pointer disabled:opacity-50 shadow-lg shadow-green-500/20 transition">
              {simLoading ? <RotateCcw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              {tr.hardware?.start || 'Start Simulation'}
            </button>
          )}
        </div>
      </div>

      {/* ═══ Stats Bar ═══ */}
      <div className="grid grid-cols-5 gap-3">
        {[
          { label: tr.hardware?.sensorsOnline || 'Sensors Online', value: `${activeSensors}/${sensors.length}`, icon: Radio, color: 'green' },
          { label: tr.hardware?.activeZones || 'Active Zones', value: `${activeZones}/${zones.length}`, icon: Droplets, color: 'blue' },
          { label: tr.hardware?.avgMoisture || 'Avg Moisture', value: `${avgMoisture}%`, icon: Gauge, color: 'cyan' },
          { label: tr.hardware?.ticks || 'Data Ticks', value: tickCount, icon: Activity, color: 'purple' },
          { label: tr.hardware?.interval || 'Interval', value: '5s', icon: Timer, color: 'amber' },
        ].map((s, i) => {
          const Icon = s.icon;
          return (
            <div key={i} className="bg-white rounded-xl border border-gray-100 p-3 flex items-center gap-3">
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center bg-${s.color}-100`}>
                <Icon className={`w-5 h-5 text-${s.color}-600`} />
              </div>
              <div>
                <p className="text-lg font-bold text-gray-900">{s.value}</p>
                <p className="text-[10px] text-gray-400">{s.label}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* ═══ Architecture Diagram + Event Log ═══ */}
      <div className="grid grid-cols-3 gap-4">
        {/* SVG Architecture */}
        <div className="col-span-2 bg-white rounded-xl border border-gray-100 p-4">
          <h3 className="text-sm font-bold text-gray-800 flex items-center gap-2 mb-3">
            <Cpu className="w-4 h-4 text-green-600" />
            {tr.hardware?.archTitle || 'System Architecture'}
          </h3>
          <svg viewBox="0 0 800 400" className="w-full" style={{ minHeight: 300 }}>
            {/* Background grid */}
            <defs>
              <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
                <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#f3f4f6" strokeWidth="0.5" />
              </pattern>
            </defs>
            <rect width="800" height="400" fill="url(#grid)" />

            {/* === FIELD (right side) === */}
            <rect x="580" y="40" width="200" height="340" rx="16" fill="#ecfdf5" stroke="#86efac" strokeWidth="2" strokeDasharray="8 4" />
            <text x="680" y="70" textAnchor="middle" fill="#16a34a" fontSize="13" fontWeight="bold">🌾 {tr.hardware?.field || 'Field'}</text>
            <text x="680" y="88" textAnchor="middle" fill="#4ade80" fontSize="10">{tr.hardware?.irrigationZones || 'Irrigation Zones'}</text>

            {/* Zone boxes inside field */}
            {zones.slice(0, 3).map((z, i) => {
              const yOff = 100 + i * 95;
              const isActive = z.status === 'ACTIVE';
              return (
                <g key={z.id}>
                  <rect x="600" y={yOff} width="160" height="80" rx="10"
                    fill={isActive ? '#dbeafe' : '#f9fafb'} stroke={isActive ? '#3b82f6' : '#e5e7eb'} strokeWidth="1.5" />
                  {isActive && (
                    <rect x="600" y={yOff} width="160" height="80" rx="10" fill="none" stroke="#3b82f6" strokeWidth="2" opacity="0.3">
                      <animate attributeName="opacity" values="0.3;0;0.3" dur="1.5s" repeatCount="indefinite" />
                    </rect>
                  )}
                  <text x="680" y={yOff + 20} textAnchor="middle" fill="#1e3a5f" fontSize="11" fontWeight="bold">{z.name}</text>
                  <text x="680" y={yOff + 38} textAnchor="middle" fill={isActive ? '#2563eb' : '#6b7280'} fontSize="20" fontWeight="bold">{z.soilMoisture.toFixed(1)}%</text>
                  <text x="680" y={yOff + 55} textAnchor="middle" fill="#9ca3af" fontSize="9">
                    {z.cropType} · {isActive ? '🚿 Irrigating' : '💤 Idle'}
                  </text>
                  <circle cx="614" cy={yOff + 12} r="4" fill={isActive ? '#22c55e' : '#d1d5db'}>
                    {isActive && <animate attributeName="opacity" values="1;0.3;1" dur="1s" repeatCount="indefinite" />}
                  </circle>
                </g>
              );
            })}

            {/* === CONTROLLER (center) === */}
            <ArchNode x={290} y={130} w={160} h={80} label="🖥️ AgriSmart Controller" sublabel={running ? 'Processing...' : 'Standby'}
              color="#4f46e5" active={running} pulse={running} />

            {/* === PUMP (center-bottom) === */}
            <ArchNode x={310} y={280} w={120} h={60} label="⚙️ Water Pump" sublabel={activeZones > 0 ? `${activeZones} zone(s)` : 'Off'}
              color={activeZones > 0 ? '#0ea5e9' : '#94a3b8'} active={activeZones > 0} pulse={activeZones > 0} />

            {/* === VALVE (between pump and field) === */}
            <ArchNode x={480} y={290} w={80} h={40} label="🔧 Valve" sublabel=""
              color={activeZones > 0 ? '#06b6d4' : '#94a3b8'} active={activeZones > 0} />

            {/* === SENSORS (left side) === */}
            {sensors.slice(0, 5).map((s, i) => {
              const meta = SENSOR_META[s.type] || SENSOR_META.TEMPERATURE;
              const yOff = 40 + i * 70;
              return (
                <g key={s.id}>
                  <rect x="20" y={yOff} width="140" height="55" rx="10"
                    fill={s.isOnline ? '#f0fdf4' : '#fef2f2'} stroke={s.isOnline ? '#86efac' : '#fca5a5'} strokeWidth="1.5" />
                  <text x="90" y={yOff + 18} textAnchor="middle" fill="#374151" fontSize="10" fontWeight="bold">{meta.emoji} {s.name}</text>
                  <text x="90" y={yOff + 36} textAnchor="middle" fill={s.isOnline ? '#059669' : '#dc2626'} fontSize="16" fontWeight="bold">{s.value} {s.unit}</text>
                  <circle cx="34" cy={yOff + 12} r="3" fill={s.isOnline ? '#22c55e' : '#ef4444'}>
                    {s.isOnline && running && <animate attributeName="opacity" values="1;0.3;1" dur="1.5s" repeatCount="indefinite" />}
                  </circle>
                  {/* Data pipe from sensor to controller */}
                  <DataPipe x1={160} y1={yOff + 28} x2={290} y2={170} active={running && s.isOnline} color="#22c55e" />
                </g>
              );
            })}

            {/* Data pipe: controller → pump */}
            <DataPipe x1={370} y1={210} x2={370} y2={280} active={running} color="#4f46e5" />

            {/* Data pipe: pump → valve */}
            <DataPipe x1={430} y1={310} x2={480} y2={310} active={activeZones > 0} color="#0ea5e9" />

            {/* Data pipe: valve → field zones */}
            {zones.slice(0, 3).map((z, i) => {
              const yOff = 140 + i * 95;
              return <DataPipe key={z.id} x1={560} y1={310} x2={600} y2={yOff} active={z.status === 'ACTIVE'} color="#3b82f6" />;
            })}

            {/* === CLOUD / DATABASE (top center) === */}
            <ArchNode x={300} y={20} w={140} h={50} label="☁️ Cloud Database" sublabel="PostgreSQL"
              color="#8b5cf6" active={running} pulse={false} />
            <DataPipe x1={370} y1={70} x2={370} y2={130} active={running} color="#8b5cf6" />

            {/* Legend */}
            <g transform="translate(20, 380)">
              <circle cx="0" cy="0" r="3" fill="#22c55e" />
              <text x="8" y="3" fill="#6b7280" fontSize="8">{tr.hardware?.dataFlow || 'Data Flow'}</text>
              <circle cx="80" cy="0" r="3" fill="#3b82f6" />
              <text x="88" y="3" fill="#6b7280" fontSize="8">{tr.hardware?.waterFlow || 'Water Flow'}</text>
              <circle cx="160" cy="0" r="3" fill="#4f46e5" />
              <text x="168" y="3" fill="#6b7280" fontSize="8">{tr.hardware?.controlSignal || 'Control'}</text>
            </g>
          </svg>
        </div>

        {/* Event Log */}
        <div className="bg-white rounded-xl border border-gray-100 p-4 flex flex-col">
          <h3 className="text-sm font-bold text-gray-800 flex items-center gap-2 mb-3">
            <Activity className="w-4 h-4 text-purple-600" />
            {tr.hardware?.eventLog || 'Event Log'}
            {running && <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />}
          </h3>
          <div className="flex-1 overflow-y-auto max-h-[340px] space-y-0.5">
            {eventLogs.length === 0 ? (
              <p className="text-xs text-gray-400 text-center py-8">
                {tr.hardware?.noEvents || 'Start simulation to see events...'}
              </p>
            ) : (
              eventLogs.map((log, i) => <LogEntry key={i} log={log} />)
            )}
          </div>
        </div>
      </div>

      {/* ═══ Sensor Grid ═══ */}
      <div>
        <h3 className="text-sm font-bold text-gray-800 flex items-center gap-2 mb-3">
          <Radio className="w-4 h-4 text-green-600" />
          {tr.hardware?.sensorReadings || 'Sensor Readings'}
          {running && <span className="text-[10px] bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-medium animate-pulse">{tr.hardware?.liveTag || '● LIVE'}</span>}
        </h3>
        {sensors.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-100 p-8 text-center">
            <WifiOff className="w-8 h-8 text-gray-300 mx-auto mb-2" />
            <p className="text-sm text-gray-500">{tr.hardware?.noSensors || 'No sensors found. Make sure the database is seeded.'}</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3">
            {sensors.map((s) => (
              <SensorCard key={s.id} sensor={s} prevValue={prevValuesRef.current[s.id]} />
            ))}
          </div>
        )}
      </div>

      {/* ═══ Irrigation Zones ═══ */}
      <div>
        <h3 className="text-sm font-bold text-gray-800 flex items-center gap-2 mb-3">
          <Droplets className="w-4 h-4 text-blue-600" />
          {tr.hardware?.irrigationStatus || 'Irrigation Zone Status'}
        </h3>
        {zones.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-100 p-8 text-center">
            <Droplets className="w-8 h-8 text-gray-300 mx-auto mb-2" />
            <p className="text-sm text-gray-500">{tr.hardware?.noZones || 'No irrigation zones found.'}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {zones.map((z) => <ZoneCard key={z.id} zone={z} t={tr} />)}
          </div>
        )}
      </div>
    </div>
  );
}
