const DEFAULT_JETSON_API_URL = '/jetson-irrigation';
const REQUEST_TIMEOUT_MS = 4000;

export const JETSON_API_URL = (
  import.meta.env.VITE_JETSON_API_URL ||
  DEFAULT_JETSON_API_URL
).replace(/\/+$/, '');

async function requestJetson(path, options = {}) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${JETSON_API_URL}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });

    if (!response.ok) {
      throw new Error(`Jetson API returned ${response.status}`);
    }

    const text = await response.text();
    return text ? JSON.parse(text) : {};
  } catch (error) {
    throw new Error(error.name === 'AbortError' ? 'Jetson disconnected' : error.message);
  } finally {
    window.clearTimeout(timeout);
  }
}

export function getIrrigationStatus() {
  return requestJetson('/status');
}

export function setIrrigationMode(mode, action = 'PUMP_OFF') {
  const normalizedMode = String(mode).toUpperCase();
  const payload = { mode: normalizedMode };

  if (normalizedMode === 'MANUAL') {
    payload.action = action;
  }

  return requestJetson('/control', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function sendPumpCommand(action) {
  return requestJetson('/control', {
    method: 'POST',
    body: JSON.stringify({
      mode: 'MANUAL',
      action,
    }),
  });
}
