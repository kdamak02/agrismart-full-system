import { createElement, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BrainCircuit,
  CheckCircle2,
  Droplets,
  Gauge,
  Power,
  RefreshCw,
  Settings,
  Sparkles,
  Waves,
  Zap,
} from 'lucide-react';
import {
  getIrrigationStatus,
  JETSON_API_URL,
  sendPumpCommand,
  setIrrigationMode,
} from '../services/irrigationApi';
import useLangStore from '../stores/langStore';

const POLL_INTERVAL_MS = 1000;

const COPY = {
  fr: {
    title: "Gestion de l'irrigation",
    subtitle: 'Controle intelligent local via ESP32, Jetson et IA LSTM',
    live: 'Live',
    disconnected: 'Jetson disconnected',
    disconnectedHint: "Impossible de joindre l'API Jetson. Les dernieres valeurs restent visibles.",
    soilMoisture: 'Humidite du sol',
    waterLevel: "Niveau d'eau",
    predictedMoisture: 'Humidite predite',
    pumpStatus: 'Etat pompe',
    aiDecision: 'Decision IA',
    reason: 'Raison',
    currentMode: 'Mode actuel',
    auto: 'AUTO',
    manual: 'MANUAL',
    autoControl: "L'IA controle automatiquement la pompe.",
    manualControl: 'Controle manuel actif.',
    pumpOn: 'Pump ON',
    pumpOff: 'Pump OFF',
    commandPanel: 'Controle pompe',
    sensorPanel: 'Lecture capteurs',
    decisionPanel: 'Agent IA',
    lastUpdate: 'Derniere mise a jour',
    waiting: 'En attente des donnees Jetson',
    api: 'API Jetson',
    sending: 'Envoi...',
    on: 'ON',
    off: 'OFF',
    unknown: '--',
  },
  en: {
    title: 'Irrigation management',
    subtitle: 'Local smart control through ESP32, Jetson, and LSTM AI',
    live: 'Live',
    disconnected: 'Jetson disconnected',
    disconnectedHint: 'The Jetson API is unreachable. Last known values stay visible.',
    soilMoisture: 'Soil moisture',
    waterLevel: 'Water level',
    predictedMoisture: 'Predicted moisture',
    pumpStatus: 'Pump status',
    aiDecision: 'AI decision',
    reason: 'Reason',
    currentMode: 'Current mode',
    auto: 'AUTO',
    manual: 'MANUAL',
    autoControl: 'AI is controlling the pump automatically.',
    manualControl: 'Manual pump control is active.',
    pumpOn: 'Pump ON',
    pumpOff: 'Pump OFF',
    commandPanel: 'Pump control',
    sensorPanel: 'Sensor readings',
    decisionPanel: 'AI agent',
    lastUpdate: 'Last update',
    waiting: 'Waiting for Jetson data',
    api: 'Jetson API',
    sending: 'Sending...',
    on: 'ON',
    off: 'OFF',
    unknown: '--',
  },
};

const EMPTY_STATUS = {
  soilMoisture: null,
  waterLevel: null,
  predictedMoisture: null,
  action: null,
  reason: null,
  pumpStatus: null,
  controlMode: null,
  aiAction: null,
  manualAction: null,
  updatedAt: null,
};

function asNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function clampPercent(value) {
  if (value === null || value === undefined) return 0;
  return Math.min(100, Math.max(0, Number(value)));
}

function formatPercent(value, digits = 0, fallback = '--') {
  if (value === null || value === undefined) return fallback;
  return `${Number(value).toFixed(digits)}%`;
}

function normalizeStatus(payload) {
  return {
    soilMoisture: asNumber(payload?.soil_moisture),
    waterLevel: asNumber(payload?.water_level),
    predictedMoisture: asNumber(payload?.predicted_moisture),
    action: payload?.action || null,
    reason: payload?.reason || null,
    pumpStatus: payload?.pump_status || null,
    controlMode: payload?.control_mode || null,
    aiAction: payload?.ai_action || null,
    manualAction: payload?.manual_action || null,
    updatedAt: new Date(),
  };
}

function statusTone(value) {
  if (value === 'PUMP_ON' || value === 'ON') return 'bg-green-50 text-green-700 ring-green-100';
  if (value === 'PUMP_OFF' || value === 'OFF') return 'bg-gray-100 text-gray-600 ring-gray-200';
  return 'bg-amber-50 text-amber-700 ring-amber-100';
}

function MetricCard({ icon, label, value, detail, percent, tone = 'primary' }) {
  const toneClasses = {
    primary: 'bg-primary-50 text-primary-600 from-primary-400 to-primary-600',
    blue: 'bg-blue-50 text-blue-600 from-blue-400 to-blue-600',
    amber: 'bg-amber-50 text-amber-600 from-amber-400 to-amber-600',
    gray: 'bg-gray-100 text-gray-600 from-gray-400 to-gray-600',
  };
  const classes = toneClasses[tone] || toneClasses.primary;

  return (
    <div className="bg-white rounded-xl border border-gray-100 p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-gray-500">{label}</p>
          <p className="mt-2 text-2xl font-bold text-gray-900">{value}</p>
          <p className="mt-1 min-h-5 text-xs text-gray-400">{detail}</p>
        </div>
        <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${classes.split(' ').slice(0, 2).join(' ')}`}>
          {createElement(icon, { className: 'w-5 h-5' })}
        </div>
      </div>
      <div className="mt-4 h-2 rounded-full bg-gray-100 overflow-hidden">
        <div
          className={`h-full rounded-full bg-gradient-to-r ${classes.split(' ').slice(2).join(' ')}`}
          style={{ width: `${clampPercent(percent)}%` }}
        />
      </div>
    </div>
  );
}

function ModeButton({ active, disabled, label, icon, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`h-11 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-60 disabled:cursor-not-allowed ${
        active
          ? 'bg-primary-500 text-white shadow-md shadow-primary-500/25'
          : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
      }`}
    >
      {createElement(icon, { className: 'w-4 h-4' })}
      {label}
    </button>
  );
}

export default function Irrigation() {
  const { lang } = useLangStore();
  const labels = COPY[lang] || COPY.en;
  const [status, setStatus] = useState(EMPTY_STATUS);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const [commandLoading, setCommandLoading] = useState(false);

  const loadStatus = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const payload = await getIrrigationStatus();
      setStatus(normalizeStatus(payload));
      setConnected(true);
      setError('');
    } catch (err) {
      setConnected(false);
      setError(labels.disconnected);
      console.error(err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [labels.disconnected]);

  useEffect(() => {
    loadStatus();
    const interval = window.setInterval(() => loadStatus(true), POLL_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [loadStatus]);

  const currentMode = (status.controlMode || '').toUpperCase();
  const currentModeLabel = currentMode || labels.unknown;
  const pumpStatus = (status.pumpStatus || '').toUpperCase();
  const isManual = currentMode === 'MANUAL';
  const isAuto = currentMode === 'AUTO';
  const isPumpOn = pumpStatus === 'ON';
  const lastUpdate = useMemo(() => {
    if (!status.updatedAt) return labels.waiting;
    return status.updatedAt.toLocaleTimeString(lang === 'fr' ? 'fr-FR' : 'en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }, [lang, labels.waiting, status.updatedAt]);

  const handleModeChange = async (mode) => {
    if (commandLoading || (currentMode && currentMode === mode)) return;
    setCommandLoading(true);
    setError('');
    try {
      const currentAction = isPumpOn ? 'PUMP_ON' : 'PUMP_OFF';
      await setIrrigationMode(mode, currentAction);
      await loadStatus(true);
    } catch (err) {
      setConnected(false);
      setError(labels.disconnected);
      console.error(err);
    } finally {
      setCommandLoading(false);
    }
  };

  const handlePumpCommand = async (action) => {
    if (commandLoading || !isManual) return;
    setCommandLoading(true);
    setError('');
    try {
      await sendPumpCommand(action);
      await loadStatus(true);
    } catch (err) {
      setConnected(false);
      setError(labels.disconnected);
      console.error(err);
    } finally {
      setCommandLoading(false);
    }
  };

  const actionLabel = status.action || labels.unknown;
  const aiActionLabel = status.aiAction || labels.unknown;
  const manualActionLabel = status.manualAction || labels.unknown;
  const pumpLabel = isPumpOn ? labels.on : pumpStatus || labels.unknown;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-gray-900">{labels.title}</h1>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ${
                connected ? 'bg-green-50 text-green-700 ring-green-100' : 'bg-red-50 text-red-700 ring-red-100'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${connected ? 'bg-green-500 animate-pulse' : 'bg-red-500'}`} />
              {connected ? labels.live : labels.disconnected}
            </span>
          </div>
          <p className="text-sm text-gray-500 mt-1">{labels.subtitle}</p>
        </div>

        <div className="bg-white rounded-xl border border-gray-100 px-4 py-3 shadow-sm">
          <p className="text-[11px] font-medium uppercase tracking-wide text-gray-400">{labels.api}</p>
          <p className="mt-1 max-w-full truncate text-sm font-semibold text-gray-800">{JETSON_API_URL}</p>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-100 rounded-xl p-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-red-100 text-red-600 flex items-center justify-center flex-shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-red-700">{labels.disconnected}</p>
              <p className="text-xs text-red-600 mt-0.5">{labels.disconnectedHint}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => loadStatus()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-red-700 ring-1 ring-red-100 hover:bg-red-50"
          >
            <RefreshCw className="w-4 h-4" />
            Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricCard
          icon={Droplets}
          label={labels.soilMoisture}
          value={formatPercent(status.soilMoisture)}
          detail={loading ? labels.waiting : labels.sensorPanel}
          percent={status.soilMoisture}
          tone="primary"
        />
        <MetricCard
          icon={Waves}
          label={labels.waterLevel}
          value={formatPercent(status.waterLevel)}
          detail={labels.sensorPanel}
          percent={status.waterLevel}
          tone="blue"
        />
        <MetricCard
          icon={Sparkles}
          label={labels.predictedMoisture}
          value={formatPercent(status.predictedMoisture, 2)}
          detail={labels.decisionPanel}
          percent={status.predictedMoisture}
          tone="amber"
        />
        <MetricCard
          icon={Power}
          label={labels.pumpStatus}
          value={pumpLabel}
          detail={isPumpOn ? 'Relay active' : 'Relay idle'}
          percent={isPumpOn ? 100 : 0}
          tone={isPumpOn ? 'primary' : 'gray'}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white rounded-xl border border-gray-100 p-5 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <div className="w-10 h-10 rounded-xl bg-primary-50 text-primary-600 flex items-center justify-center">
                  <BrainCircuit className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-gray-900">{labels.decisionPanel}</h2>
                  <p className="text-xs text-gray-400">{labels.lastUpdate}: {lastUpdate}</p>
                </div>
              </div>
            </div>

            <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ${statusTone(actionLabel)}`}>
              <Zap className="w-3.5 h-3.5" />
              {actionLabel}
            </span>
          </div>

          <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-xl bg-gray-50 p-4">
              <p className="text-xs font-medium text-gray-500">{labels.aiDecision}</p>
              <p className="mt-2 text-lg font-bold text-gray-900">{aiActionLabel}</p>
            </div>
            <div className="rounded-xl bg-gray-50 p-4">
              <p className="text-xs font-medium text-gray-500">{labels.currentMode}</p>
              <p className="mt-2 text-lg font-bold text-gray-900">{currentModeLabel}</p>
            </div>
            <div className="rounded-xl bg-gray-50 p-4">
              <p className="text-xs font-medium text-gray-500">Manual action</p>
              <p className="mt-2 text-lg font-bold text-gray-900">{manualActionLabel}</p>
            </div>
          </div>

          <div className="mt-5 rounded-xl border border-primary-100 bg-primary-50/60 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-primary-700">{labels.reason}</p>
            <p className="mt-2 text-sm leading-6 text-gray-700">{status.reason || labels.waiting}</p>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-gray-100 p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 rounded-xl bg-primary-50 text-primary-600 flex items-center justify-center">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-gray-900">{labels.commandPanel}</h2>
              <p className="text-xs text-gray-400">{isManual ? labels.manualControl : isAuto ? labels.autoControl : labels.waiting}</p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <ModeButton
              active={isAuto}
              disabled={commandLoading}
              icon={BrainCircuit}
              label={labels.auto}
              onClick={() => handleModeChange('AUTO')}
            />
            <ModeButton
              active={isManual}
              disabled={commandLoading}
              icon={Settings}
              label={labels.manual}
              onClick={() => handleModeChange('MANUAL')}
            />
          </div>

          <div className="mt-5 rounded-xl border border-gray-100 bg-gray-50 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-gray-500">{labels.currentMode}</p>
                <p className="mt-1 text-lg font-bold text-gray-900">{currentModeLabel}</p>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${
                isManual
                  ? 'bg-amber-50 text-amber-700 ring-amber-100'
                  : isAuto
                    ? 'bg-green-50 text-green-700 ring-green-100'
                    : 'bg-gray-100 text-gray-600 ring-gray-200'
              }`}>
                {isManual ? labels.manualControl : isAuto ? labels.autoControl : labels.waiting}
              </span>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handlePumpCommand('PUMP_ON')}
              disabled={!isManual || commandLoading}
              className="h-12 rounded-xl bg-primary-500 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md shadow-primary-500/25 hover:bg-primary-600 disabled:bg-gray-200 disabled:text-gray-400 disabled:shadow-none disabled:cursor-not-allowed"
            >
              <Power className="w-4 h-4" />
              {commandLoading ? labels.sending : labels.pumpOn}
            </button>
            <button
              type="button"
              onClick={() => handlePumpCommand('PUMP_OFF')}
              disabled={!isManual || commandLoading}
              className="h-12 rounded-xl bg-gray-900 text-white text-sm font-bold flex items-center justify-center gap-2 hover:bg-gray-800 disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed"
            >
              <Power className="w-4 h-4" />
              {labels.pumpOff}
            </button>
          </div>

          <div className="mt-5 flex items-center justify-between rounded-xl bg-white border border-gray-100 p-3">
            <div className="flex items-center gap-2">
              {connected ? (
                <CheckCircle2 className="w-4 h-4 text-green-600" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-red-600" />
              )}
              <span className="text-xs font-medium text-gray-500">{labels.lastUpdate}</span>
            </div>
            <span className="text-xs font-semibold text-gray-900">{lastUpdate}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-gray-100 p-5 shadow-sm">
          <div className="flex items-center gap-3">
            <Gauge className="w-5 h-5 text-primary-600" />
            <div>
              <p className="text-xs text-gray-500">{labels.soilMoisture}</p>
              <p className="text-lg font-bold text-gray-900">{formatPercent(status.soilMoisture)}</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 p-5 shadow-sm">
          <div className="flex items-center gap-3">
            <Waves className="w-5 h-5 text-blue-600" />
            <div>
              <p className="text-xs text-gray-500">{labels.waterLevel}</p>
              <p className="text-lg font-bold text-gray-900">{formatPercent(status.waterLevel)}</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 p-5 shadow-sm">
          <div className="flex items-center gap-3">
            <Sparkles className="w-5 h-5 text-amber-600" />
            <div>
              <p className="text-xs text-gray-500">{labels.predictedMoisture}</p>
              <p className="text-lg font-bold text-gray-900">{formatPercent(status.predictedMoisture, 2)}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
