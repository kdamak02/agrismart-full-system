const defaultOrigin =
  typeof window !== 'undefined' && window.location?.origin
    ? window.location.origin
    : '';

export const API_BASE_URL =
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? 'http://localhost:5000' : defaultOrigin);

export const ML_API_BASE_URL =
  import.meta.env.VITE_ML_API_URL ||
  (import.meta.env.DEV ? 'http://localhost:8000' : defaultOrigin);
