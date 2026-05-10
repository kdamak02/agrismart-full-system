import { create } from 'zustand';
import api from '../api/axios';

function buildSensorSnapshot(sensors) {
  const safeSensors = Array.isArray(sensors) ? sensors : [];
  const totals = {};
  const counts = {};
  const latestByType = {};

  for (const sensor of safeSensors) {
    const type = String(sensor?.type || '').toUpperCase();
    const value = Number(sensor?.value);
    if (!type || !Number.isFinite(value)) continue;

    totals[type] = (totals[type] || 0) + value;
    counts[type] = (counts[type] || 0) + 1;

    const previous = latestByType[type];
    const previousTime = previous?.lastReading ? Date.parse(previous.lastReading) : -Infinity;
    const currentTime = sensor?.lastReading ? Date.parse(sensor.lastReading) : Date.now();
    if (!previous || currentTime >= previousTime) {
      latestByType[type] = sensor;
    }
  }

  const averages = Object.keys(totals).reduce((acc, type) => {
    acc[type] = parseFloat((totals[type] / counts[type]).toFixed(2));
    return acc;
  }, {});

  return { averages, latestByType };
}

/**
 * Global Simulation Store
 * Manages simulation mode across the entire application.
 * When active, an SSE connection streams real-time tick events from the backend.
 * Every tick increments `tick`, which pages can watch to auto-re-fetch data.
 */
const useSimulationStore = create((set, get) => ({
  running: false,
  tick: 0,
  loading: false,
  abortController: null,
  latestSensors: [],
  latestZones: [],
  sensorAverages: {},
  latestSensorsByType: {},

  /* ─── Start simulation ─── */
  start: async () => {
    set({ loading: true });
    try {
      await api.post('/hardware/start');
      set({ running: true, loading: false });
      get().connectSSE();
    } catch (err) {
      console.error('Simulation start failed:', err);
      set({ loading: false });
    }
  },

  /* ─── Stop simulation ─── */
  stop: async () => {
    set({ loading: true });
    try {
      await api.post('/hardware/stop');
    } catch (err) {
      console.error('Simulation stop failed:', err);
    }
    get().disconnectSSE();
    set({ running: false, loading: false });
  },

  /* ─── Check initial state ─── */
  checkStatus: async () => {
    try {
      const { data } = await api.get('/hardware/status');
      const sensors = Array.isArray(data?.sensors) ? data.sensors : [];
      const zones = Array.isArray(data?.zones) ? data.zones : [];
      const snapshot = buildSensorSnapshot(sensors);

      set({
        running: Boolean(data?.running),
        latestSensors: sensors,
        latestZones: zones,
        sensorAverages: snapshot.averages,
        latestSensorsByType: snapshot.latestByType,
      });

      if (data.running) {
        get().connectSSE();
      } else {
        get().disconnectSSE();
      }
    } catch (_) {}
  },

  /* ─── SSE connection ─── */
  connectSSE: () => {
    const state = get();
    if (state.abortController) state.abortController.abort();

    const controller = new AbortController();
    set({ abortController: controller });

    const token = localStorage.getItem('agrismart_token');
    const run = async () => {
      try {
        const res = await fetch('/api/hardware/events', {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split('\n\n');
          buffer = parts.pop() || '';

          for (const chunk of parts) {
            const dataLine = chunk.split('\n').find((l) => l.startsWith('data: '));
            if (!dataLine) continue;
            try {
              const data = JSON.parse(dataLine.slice(6));
              if (data.type === 'stopped') {
                set({ running: false });
                return;
              }
              if (data.type === 'connected') continue;
              const sensors = Array.isArray(data?.sensors) ? data.sensors : [];
              const zones = Array.isArray(data?.zones) ? data.zones : [];
              const snapshot = buildSensorSnapshot(sensors);

              // Every tick → increment counter, pages watching `tick` will re-fetch
              set((s) => ({
                tick: s.tick + 1,
                latestSensors: sensors.length ? sensors : s.latestSensors,
                latestZones: zones.length ? zones : s.latestZones,
                sensorAverages: Object.keys(snapshot.averages).length ? snapshot.averages : s.sensorAverages,
                latestSensorsByType: Object.keys(snapshot.latestByType).length ? snapshot.latestByType : s.latestSensorsByType,
              }));
            } catch (_) {}
          }
        }
      } catch (err) {
        if (err.name !== 'AbortError') {
          // Retry after delay if not intentionally aborted
          setTimeout(() => {
            if (get().running) run();
          }, 3000);
        }
      }
    };
    run();
  },

  disconnectSSE: () => {
    const { abortController } = get();
    if (abortController) abortController.abort();
    set({ abortController: null });
  },
}));

export default useSimulationStore;
