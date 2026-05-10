import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bug,
  ChevronLeft,
  ChevronRight,
  FastForward,
  Image as ImageIcon,
  Leaf,
  Minus,
  Pause,
  Play,
  Plus,
  Rewind,
  SkipBack,
  SkipForward,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useLocation } from 'react-router-dom';
import api from '../api/axios';
import useFarmStore from '../stores/farmStore';
import useLangStore from '../stores/langStore';
import useSimulationStore from '../stores/simulationStore';
import styles from './DiseaseDetection.module.css';

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const HISTORY_PAGE_SIZE = 5;

const SEVERITY_STYLES = {
  LOW: 'bg-emerald-100 text-emerald-700',
  MEDIUM: 'bg-amber-100 text-amber-700',
  HIGH: 'bg-orange-100 text-orange-700',
  CRITICAL: 'bg-rose-100 text-rose-700',
};

function formatLabel(label) {
  if (!label) return 'Unknown';
  const parts = String(label).split('___');
  if (parts.length === 2) {
    return `${parts[0].replace(/_/g, ' ')} - ${parts[1].replace(/_/g, ' ')}`;
  }
  return String(label).replace(/_/g, ' ');
}

function isHealthyLabel(label) {
  return String(label || '').toLowerCase().includes('healthy');
}

function formatConfidence(value) {
  return `${(Math.max(0, Math.min(1, Number(value) || 0)) * 100).toFixed(1)}%`;
}

function clamp01(value) {
  return Math.min(1, Math.max(0, Number(value) || 0));
}

function getBboxStyle(bboxNorm) {
  if (!Array.isArray(bboxNorm) || bboxNorm.length !== 4) return null;
  const [left, top, width, height] = bboxNorm.map((value) => clamp01(value));
  if (width <= 0 || height <= 0) return null;
  return {
    left: `${left * 100}%`,
    top: `${top * 100}%`,
    width: `${width * 100}%`,
    height: `${height * 100}%`,
  };
}

function getContourPoints(points) {
  if (!Array.isArray(points) || points.length < 3) return '';
  return points
    .map((point) => {
      if (!Array.isArray(point) || point.length < 2) return null;
      const x = clamp01(point[0]) * 100;
      const y = clamp01(point[1]) * 100;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .filter(Boolean)
    .join(' ');
}

export default function DiseaseDetection() {
  const [detections, setDetections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [detecting, setDetecting] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [animationMode, setAnimationMode] = useState('loop');
  const [isPlaying, setIsPlaying] = useState(true);
  const [progress, setProgress] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [overlayOpacity, setOverlayOpacity] = useState(0.95);
  const [speed, setSpeed] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);
  const [selectedDetectionId, setSelectedDetectionId] = useState(null);
  const { selectedFarm } = useFarmStore();
  const { t, lang } = useLangStore();
  const { tick } = useSimulationStore();
  const location = useLocation();
  const fileInputRef = useRef(null);
  const directionRef = useRef(1);
  const intervalRef = useRef(null);

  const dateFmt = lang === 'fr' ? 'fr-FR' : 'en-GB';

  const severityMap = useMemo(
    () => ({
      LOW: { color: SEVERITY_STYLES.LOW, label: t?.diseases?.low || 'Low' },
      MEDIUM: { color: SEVERITY_STYLES.MEDIUM, label: t?.diseases?.medium || 'Medium' },
      HIGH: { color: SEVERITY_STYLES.HIGH, label: t?.diseases?.high || 'High' },
      CRITICAL: { color: SEVERITY_STYLES.CRITICAL, label: t?.diseases?.critical || 'Critical' },
    }),
    [t],
  );

  useEffect(() => {
    loadDetections();
  }, [selectedFarm]);

  useEffect(() => {
    if (tick > 0) loadDetections(true);
  }, [tick]);

  useEffect(() => {
    setHistoryPage(1);
  }, [detections.length]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const loadDetections = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const params = selectedFarm ? { farmId: selectedFarm.id } : {};
      const res = await api.get('/diseases', { params });
      setDetections(res.data);
    } catch (err) {
      console.error(err);
    }
    if (!silent) setLoading(false);
  };

  const handleFileSelect = (file) => {
    if (!file) return;
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError('Please upload a JPG, PNG, or WEBP image.');
      return;
    }

    setError('');
    setSelectedFile(file);
    setResult(null);
    const nextUrl = URL.createObjectURL(file);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextUrl;
    });
  };

  const handleDetect = async () => {
    if (!selectedFile) {
      setError('Select a leaf image to analyze.');
      return;
    }

    setDetecting(true);
    setError('');
    setResult(null);

    try {
      const formData = new FormData();
      formData.append('image', selectedFile);
      if (selectedFarm?.id) {
        formData.append('farmId', selectedFarm.id);
      }

      const res = await api.post('/diseases/detect', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setResult(res.data);
      loadDetections();
    } catch (err) {
      console.error(err);
      setError('Analysis failed. Please try another image.');
    }

    setDetecting(false);
  };

  const heatmapSrc = result?.heatmap?.overlay_base64 || previewUrl;
  const inputSrc = result?.heatmap?.input_base64 || previewUrl;
  const focusSrc = result?.heatmap?.transparent_base64 || result?.heatmap?.overlay_base64 || '';
  const focusMeta = result?.heatmap?.focus || {};
  const bboxStyle = getBboxStyle(focusMeta?.bbox_norm);
  const contourPoints = getContourPoints(focusMeta?.contour_points);
  const outputSize = Array.isArray(result?.heatmap?.output_size) ? result.heatmap.output_size : [];
  const imageFrameStyle = outputSize[0] && outputSize[1] ? { aspectRatio: `${outputSize[0]} / ${outputSize[1]}` } : undefined;
  const affectedPercent = Number(focusMeta?.affected_percent ?? 0);
  const topLabel = result?.disease?.label || result?.diseaseName || '';
  const topConfidence = result?.disease?.confidence ?? result?.confidence ?? 0;
  const status = result?.disease?.status || (isHealthyLabel(topLabel) ? 'Healthy' : 'Diseased');
  const statusTone = String(status).toLowerCase() === 'healthy' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700';
  const totalHistoryPages = Math.max(1, Math.ceil(detections.length / HISTORY_PAGE_SIZE));
  const safeHistoryPage = Math.min(historyPage, totalHistoryPages);
  const historyStart = (safeHistoryPage - 1) * HISTORY_PAGE_SIZE;
  const visibleDetections = detections.slice(historyStart, historyStart + HISTORY_PAGE_SIZE);

  const animatedLayerStyle = {
    opacity: focusSrc ? overlayOpacity : 0,
    transform: `scale(${zoom})`,
    clipPath: `inset(0 ${100 - progress * 100}% 0 0)`,
    willChange: 'clip-path, transform, opacity',
  };

  useEffect(() => {
    if (!isPlaying || !focusSrc) {
      if (intervalRef.current) window.clearInterval(intervalRef.current);
      intervalRef.current = null;
      return undefined;
    }

    const tickMs = Math.max(10, Math.round(60 / Math.max(0.25, Math.min(2, speed))));
    intervalRef.current = window.setInterval(() => {
      setProgress((current) => {
        const step = 0.028 * Math.max(0.25, Math.min(2, speed));
        const next = current + directionRef.current * step;

        if (animationMode === 'once') {
          if (next >= 1) {
            setIsPlaying(false);
            return 1;
          }
          return clamp01(next);
        }

        if (animationMode === 'reflect') {
          if (next >= 1) {
            directionRef.current = -1;
            return 1;
          }
          if (next <= 0) {
            directionRef.current = 1;
            return 0;
          }
          return clamp01(next);
        }

        return next >= 1 ? 0 : clamp01(next);
      });
    }, tickMs);

    return () => {
      if (intervalRef.current) window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    };
  }, [animationMode, focusSrc, isPlaying, speed]);

  const setFrameProgress = (value) => {
    directionRef.current = 1;
    setIsPlaying(false);
    setProgress(clamp01(value));
  };

  const nudgeProgress = (amount) => {
    directionRef.current = amount >= 0 ? 1 : -1;
    setIsPlaying(false);
    setProgress((current) => clamp01(current + amount));
  };

  const restartAnimation = () => {
    directionRef.current = 1;
    setProgress(0);
    setIsPlaying(true);
  };

  const finishAnimation = () => {
    directionRef.current = 1;
    setProgress(1);
    setIsPlaying(false);
  };

  const loadDetection = (d) => {
    if (!d) return;
    setResult(d);
    setSelectedDetectionId(d.id || null);
    if (d.heatmap?.overlay_base64) setPreviewUrl(d.heatmap.overlay_base64);
    else if (d.image_base64) setPreviewUrl(d.image_base64);
    else if (d.image_url) setPreviewUrl(d.image_url);
  };

  useEffect(() => {
    const searchParams = new URLSearchParams(location.search || '');
    const deepLinkId = searchParams.get('detectionId');
    if (!deepLinkId || detections.length === 0) return;

    const target = detections.find((entry) => entry.id === deepLinkId);
    if (!target) return;

    loadDetection(target);
    const targetIndex = detections.findIndex((entry) => entry.id === deepLinkId);
    if (targetIndex >= 0) {
      setHistoryPage(Math.floor(targetIndex / HISTORY_PAGE_SIZE) + 1);
    }
  }, [location.search, detections]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <section className={`relative overflow-hidden rounded-4xl border border-slate-200 bg-white shadow-[0_24px_80px_rgba(15,23,42,0.08)] ${styles['fancy-gradient']}`}>
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(34,197,94,0.12),transparent_30%),radial-gradient(circle_at_90%_10%,rgba(251,191,36,0.14),transparent_24%),linear-gradient(135deg,rgba(255,255,255,0.96),rgba(248,250,252,0.96))]" />
        <div className="relative grid gap-8 lg:grid-cols-[1.1fr_0.9fr] p-6 md:p-8 lg:p-10">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              <Sparkles className="h-3.5 w-3.5" />
              Leaf Health Check
            </div>
            <div className="space-y-3">
              <h1 className="font-display text-4xl md:text-5xl tracking-tight text-slate-950">
                {t?.diseases?.title || 'Disease detection'}
              </h1>
              <p className="max-w-2xl text-sm md:text-base leading-6 text-slate-600">
                {t?.diseases?.subtitle || 'Upload a leaf photo to get a clean, high-contrast disease heatmap and a simple diagnosis.'}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { label: 'Upload', value: 'Fast', tone: 'from-emerald-50 to-white' },
                { label: 'Heatmap', value: 'Spot-focused', tone: 'from-amber-50 to-white' },
                { label: 'Result', value: 'Top label', tone: 'from-sky-50 to-white' },
              ].map((item) => (
                <div key={item.label} className={`rounded-2xl border border-slate-200 bg-linear-to-br ${item.tone} p-4 shadow-sm`}>
                  <p className="text-[11px] uppercase tracking-[0.18em] text-slate-400">{item.label}</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">{item.value}</p>
                </div>
              ))}
            </div>
          </div>

          <div className={`rounded-[28px] border border-slate-200 bg-white/95 p-5 shadow-lg ${styles['card-hover']}`}>
            <div
              className={`rounded-3xl border-2 border-dashed p-5 transition ${dragActive ? 'border-emerald-400 bg-emerald-50' : 'border-slate-200 bg-slate-50'} ${styles['card-hover']}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                handleFileSelect(e.dataTransfer.files?.[0]);
              }}
            >
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                  <Upload className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">{t?.diseases?.uploadHint || 'Drop leaf image or click to upload'}</p>
                  <p className="text-xs text-slate-500">{t?.diseases?.uploadNote || 'PNG, JPG, or WEBP up to 8MB'}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-950 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
              >
                <ImageIcon className="h-4 w-4" />
                Choose image
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => handleFileSelect(e.target.files?.[0])}
              />

              {selectedFile && (
                <div className="mt-4 flex items-center gap-2 text-xs text-slate-500">
                  <ImageIcon className="h-3.5 w-3.5" />
                  {selectedFile.name}
                </div>
              )}

              {error && <p className="mt-3 text-xs text-rose-600">{error}</p>}
            </div>

            <button
              onClick={handleDetect}
              disabled={!selectedFile || detecting}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-linear-to-r from-emerald-500 to-lime-500 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-500/20 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {detecting ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              ) : (
                <Bug className="h-4 w-4" />
              )}
              {t?.diseases?.runAnalysis || 'Analyze image'}
            </button>
          </div>
        </div>
      </section>

      <section className="grid gap-8 xl:grid-cols-[1.35fr_0.65fr]">
        {/* Left: Heatmap + previews */}
        <div className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-[0_18px_60px_rgba(15,23,42,0.06)]">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-950">Heatmap overlay</h2>
              <p className="text-sm text-slate-500">Disease severity spots rendered in a cleaner map view.</p>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-500">224 × 224 focus</span>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className={`rounded-3xl border border-slate-200 bg-slate-50 p-4 ${styles['card-hover']}`}>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">Original</p>
              <div className="mt-3 flex aspect-square items-center justify-center overflow-hidden rounded-2xl bg-white">
                {previewUrl ? (
                  <img src={previewUrl} alt="Selected preview" className="h-full w-full object-contain" />
                ) : (
                  <div className="px-4 text-center text-sm text-slate-400">Upload a leaf image to see the original preview.</div>
                )}
              </div>
            </div>

            <div className={`rounded-3xl border border-slate-200 bg-slate-50 p-4 ${styles['card-hover']}`}>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">Heatmap</p>
              <div className="mt-3 relative flex aspect-square items-center justify-center overflow-hidden rounded-2xl bg-white">
                {heatmapSrc ? (
                  <div className="relative h-full w-full">
                    <img src={heatmapSrc} alt="Heatmap overlay" className="h-full w-full object-contain" />
                    <div className="pointer-events-none absolute left-3 top-3 rounded-2xl bg-slate-950/65 px-3 py-2 text-white shadow-lg backdrop-blur-sm">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/80">Disease severity</p>
                      <div className="mt-2 h-2 w-40 rounded-full bg-linear-to-r from-lime-500 via-yellow-400 to-red-500" />
                      <div className="mt-1 flex items-center justify-between text-[10px] text-white/85">
                        <span>Low</span>
                        <span>High</span>
                      </div>
                    </div>
                  </div>
                ) : previewUrl ? (
                  <div className="px-4 text-center text-sm text-slate-400">Heatmap unavailable for this image.</div>
                ) : (
                  <div className="px-4 text-center text-sm text-slate-400">Upload a leaf image to see the heatmap overlay.</div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Top prediction card */}
        <div className={`rounded-[28px] border border-slate-200 bg-white p-5 shadow-[0_18px_60px_rgba(15,23,42,0.06)] ${styles['card-hover']}`}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-slate-400">Top prediction</p>
              <h3 className="mt-1 text-lg font-semibold text-slate-950">{formatLabel(topLabel || 'Waiting for analysis')}</h3>
            </div>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusTone}`}>{status}</span>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-[11px] uppercase tracking-[0.18em] text-slate-400">Diagnosis</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">{formatLabel(topLabel || '—')}</p>
              <p className="mt-1 text-xs text-slate-500">{formatConfidence(topConfidence)} confidence</p>
            </div>
          </div>

          <div className="mt-4 rounded-2xl bg-slate-50 p-4">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Confidence</span>
              <span>{formatConfidence(topConfidence)}</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200">
              <div className="h-full rounded-full bg-linear-to-r from-emerald-500 via-amber-400 to-rose-500" style={{ width: `${Math.min(100, Math.max(0, topConfidence * 100))}%` }} />
            </div>
          </div>

          {result?.disease?.condition && (
            <div className="mt-4 rounded-2xl border border-amber-100 bg-amber-50 p-4 text-sm text-slate-700">
              <span className="font-semibold text-slate-900">Condition:</span> {formatLabel(result.disease.condition)}
              {result?.disease?.plant && (
                <div className="mt-1 text-xs text-slate-500">Detected plant: {formatLabel(result.disease.plant)}</div>
              )}
            </div>
          )}
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.4fr_0.6fr]">
            <div className={`overflow-hidden rounded-4xl border border-slate-200 bg-slate-950 shadow-[0_18px_60px_rgba(15,23,42,0.18)] ${styles['card-hover']}`}>
              <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
                <div>
                  <h3 className="text-sm font-semibold text-white">Animated disease focus</h3>
                  <p className="text-xs text-slate-400">Playback uses precomputed layers to keep the panel responsive.</p>
                </div>
                <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white">
                  {affectedPercent.toFixed(2)}% affected
                </span>
              </div>

              <div className="relative bg-slate-900" style={imageFrameStyle}>
                {inputSrc && focusSrc ? (
                  <div className="relative h-full w-full overflow-hidden">
                    <img src={inputSrc} alt="Disease focus base" className="h-full w-full object-contain" />
                    <img src={focusSrc} alt="Animated disease focus" className="absolute inset-0 h-full w-full object-contain" style={animatedLayerStyle} />

                    {bboxStyle && <div className="absolute rounded-2xl border-2 border-amber-300 shadow-[0_0_0_1px_rgba(253,224,71,0.3)]" style={bboxStyle} />}

                    {contourPoints && (
                      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                        <polyline points={contourPoints} fill="none" stroke="#22c55e" strokeWidth="0.8" strokeLinejoin="round" strokeLinecap="round" strokeDasharray="120" />
                      </svg>
                    )}

                    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-slate-950/80 to-transparent p-4 text-xs text-white">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-semibold">Focus layer animation</span>
                        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-white/80">
                          {animationMode}
                        </span>
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/15">
                        <div className="h-full rounded-full bg-linear-to-r from-lime-400 via-yellow-400 to-rose-500" style={{ width: `${progress * 100}%` }} />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex min-h-90 items-center justify-center px-6 py-16 text-center text-sm text-slate-400">
                    Upload an image and run analysis to see the animated focus panel.
                  </div>
                )}
              </div>
            </div>

            <div className={`rounded-4xl border border-slate-200 bg-white p-5 shadow-[0_18px_60px_rgba(15,23,42,0.06)] ${styles['card-hover']}`}>
              <div className="space-y-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.18em] text-slate-400">Playback controls</p>
                  <h3 className="mt-1 text-lg font-semibold text-slate-950">Fast, lightweight animation</h3>
                </div>

                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  value={progress}
                  onChange={(event) => setFrameProgress(event.target.value)}
                  className="h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-emerald-600"
                />

                <div className="mt-3 grid gap-3">
                  <label className="text-xs text-slate-500">Overlay opacity</label>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.01"
                    value={overlayOpacity}
                    onChange={(e) => setOverlayOpacity(Number(e.target.value))}
                    className="h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-emerald-600"
                  />

                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <label>Speed</label>
                    <span className="font-semibold">{speed.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min="0.25"
                    max="2"
                    step="0.05"
                    value={speed}
                    onChange={(e) => setSpeed(Number(e.target.value))}
                    className="h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-emerald-600"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button type="button" onClick={() => setZoom((value) => Math.max(0.8, value - 0.08))} className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
                    <Minus className="h-4 w-4" />
                    Zoom
                  </button>
                  <button type="button" onClick={restartAnimation} className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
                    <Rewind className="h-4 w-4" />
                    Restart
                  </button>
                  <button type="button" onClick={() => setZoom((value) => Math.min(1.35, value + 0.08))} className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
                    <Plus className="h-4 w-4" />
                    Zoom
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  <button type="button" onClick={() => nudgeProgress(-0.08)} className="inline-flex items-center justify-center gap-2 rounded-2xl bg-slate-950 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800">
                    <SkipBack className="h-4 w-4" />
                    Back
                  </button>
                  <button type="button" onClick={() => setIsPlaying(false)} className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                    <Pause className="h-4 w-4" />
                    Pause
                  </button>
                  <button type="button" onClick={() => setIsPlaying(true)} className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                    <Play className="h-4 w-4" />
                    Play
                  </button>
                  <button type="button" onClick={() => nudgeProgress(0.08)} className="inline-flex items-center justify-center gap-2 rounded-2xl bg-slate-950 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800">
                    <SkipForward className="h-4 w-4" />
                    Next
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {['once', 'loop', 'reflect'].map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        directionRef.current = 1;
                        setAnimationMode(mode);
                      }}
                      className={`rounded-2xl px-3 py-2 text-sm font-medium transition ${animationMode === mode ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/15' : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'}`}
                    >
                      {mode[0].toUpperCase() + mode.slice(1)}
                    </button>
                  ))}
                </div>

                <button type="button" onClick={finishAnimation} className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
                  <FastForward className="h-4 w-4" />
                  Finish
                </button>

                {result && (
                  <div className="rounded-3xl bg-slate-50 p-4 text-sm text-slate-700">
                    <p className="font-semibold text-slate-950">{formatLabel(topLabel)}</p>
                    <p className="mt-1 text-xs text-slate-500">{formatConfidence(topConfidence)} confidence · {status}</p>
                  </div>
                )}
              </div>
            </div>
      </section>

      <section className="rounded-[28px] border border-slate-200 bg-white shadow-[0_18px_60px_rgba(15,23,42,0.06)] overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-950">Detection history</h3>
            <p className="text-xs text-slate-400">Showing {visibleDetections.length} of {detections.length} entries</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400">Page {safeHistoryPage}/{totalHistoryPages}</span>
            <button
              type="button"
              onClick={() => setHistoryPage((value) => Math.max(1, value - 1))}
              disabled={safeHistoryPage <= 1}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Prev
            </button>
            <button
              type="button"
              onClick={() => setHistoryPage((value) => Math.min(totalHistoryPages, value + 1))}
              disabled={safeHistoryPage >= totalHistoryPages}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
        <div className="divide-y divide-slate-100">
          {detections.length === 0 && (
            <div className="px-5 py-10 text-center text-sm text-slate-400">{t?.diseases?.noDetections || 'No detections recorded.'}</div>
          )}
              {visibleDetections.map((d) => {
            const sev = severityMap[d.severity] || severityMap.LOW;
            const healthy = isHealthyLabel(d.diseaseName);
                const isSelected = selectedDetectionId && d.id === selectedDetectionId;

            return (
              <div
                key={d.id}
                onClick={() => loadDetection(d)}
                role="button"
                tabIndex={0}
                title={formatLabel(d.diseaseName)}
                className={`flex items-start gap-4 px-5 py-4 cursor-pointer transition-transform hover:shadow-lg hover:-translate-y-0.5 ${isSelected ? 'bg-emerald-50 ring-1 ring-emerald-200' : 'hover:bg-slate-50'}`}
              >
                <div className={`flex h-10 w-10 items-center justify-center rounded-2xl overflow-hidden ${healthy ? 'bg-emerald-100' : 'bg-rose-100'}`}>
                  {d.heatmap?.overlay_base64 ? (
                    <img src={d.heatmap.overlay_base64} alt="thumb" className={styles['small-thumb']} />
                  ) : healthy ? (
                    <Leaf className="h-5 w-5 text-emerald-600" />
                  ) : (
                    <Bug className="h-5 w-5 text-rose-600" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="truncate text-sm font-semibold text-slate-900">{formatLabel(d.diseaseName)}</h4>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${sev.color}`}>{sev.label}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{formatLabel(d.cropType)}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {(d.confidence * 100).toFixed(0)}% {t?.diseases?.confidence || 'Confidence'}
                    {' · '}
                    {new Date(d.detectedAt).toLocaleDateString(dateFmt, { day: 'numeric', month: 'short', year: 'numeric' })}
                  </p>
                  {d.treatment && <p className="mt-2 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-700">{d.treatment}</p>}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}