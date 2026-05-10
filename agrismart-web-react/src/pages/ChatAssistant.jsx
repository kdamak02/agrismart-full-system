import { useEffect, useState, useRef, useCallback } from 'react';
import {
  Send, Trash2, Bot, User, Sparkles, Mic, MicOff, Camera,
  Volume2, VolumeX, FileText, Upload, Loader2, Brain,
  Languages, X, Scan, Image as ImageIcon, CheckCircle2,
  AlertTriangle, Database, Zap, StopCircle, CloudSun, Droplets,
  Wind, Sun, Package,
} from 'lucide-react';
import api from '../api/axios';
import useLangStore from '../stores/langStore';
import FieldHeatmap from '../components/FieldHeatmap';
import { fetchSatelliteData } from '../api/satelliteAPI';
import { predictFromPatch, predictFromTiles } from '../api/mlPredictor';

function formatLabel(value = '') {
  return String(value || '')
    .replace(/___/g, ' - ')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Simple localStorage caching for heatmap predictions to avoid re-running heavy ML calls
function djb2Hash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = (h * 33) ^ str.charCodeAt(i);
  return (h >>> 0).toString(36);
}

function makeHeatmapCacheKey(field, mode) {
  const fid = String(field?.id || field?.name || 'unknown');
  const poly = JSON.stringify(field?.polygon || []);
  const key = `heatmap:${fid}:${mode}:${djb2Hash(poly)}`;
  return key;
}

function getCachedHeatmap(key, maxAgeMs = 1000 * 60 * 60 * 24) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.ts) return null;
    if (Date.now() - parsed.ts > maxAgeMs) {
      localStorage.removeItem(key);
      return null;
    }
    return parsed.value;
  } catch (err) {
    try { localStorage.removeItem(key); } catch (_) {}
    return null;
  }
}

function setCachedHeatmap(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify({ ts: Date.now(), value }));
  } catch (_) {}
}

function stripAssistantResultMarkers(text = '') {
  return String(text || '')
    .replace(/\n*Plant disease result:\s*[a-zA-Z0-9\-]+\s*$/gi, '')
    .replace(/\n*Field heatmap result:\s*[a-zA-Z0-9\-]+:(ndvi|ndwi|soil|risk)\s*$/gi, '')
    .replace(/\n*Weather visual result:\s*[A-Za-z0-9_-]+\s*$/gi, '')
    .replace(/\n*Resource visual result:\s*[A-Za-z0-9_-]+\s*$/gi, '')
    .replace(/\n*Cow video summary:\s*[A-Za-z0-9_-]+\s*$/gi, '')
    .replace(/\n*Annotated video:\s*(https?:\/\/\S+|\/media\/\S+|\/api\/assistant\/cow-video\/media\/\S+)\s*$/gi, '')
    .trim();
}

function normalizeVideoUrl(rawUrl) {
  if (!rawUrl) return '';
  const value = String(rawUrl).trim();
  const hostOrigin = `${window.location.protocol}//${window.location.hostname}`;

  if (value.startsWith('/media/')) {
    return `${hostOrigin}:8000${value}`;
  }

  if (/^https?:\/\/0\.0\.0\.0(?::\d+)?\//i.test(value)) {
    return value.replace(/^https?:\/\/0\.0\.0\.0(?::\d+)?/i, `${hostOrigin}:8000`);
  }

  return value;
}

function LightweightVideoPlayer({ src, fallbackSrc = '', className = '' }) {
  const [error, setError] = useState(false);
  const [usingFallback, setUsingFallback] = useState(false);
  const safePrimarySrc = normalizeVideoUrl(src);
  const safeFallbackSrc = normalizeVideoUrl(fallbackSrc);
  const activeSrc = usingFallback ? safeFallbackSrc : safePrimarySrc;

  useEffect(() => {
    setError(false);
    setUsingFallback(false);
  }, [safePrimarySrc, safeFallbackSrc]);

  if (!activeSrc) return null;

  const handleVideoError = () => {
    if (!usingFallback && safeFallbackSrc && safeFallbackSrc !== safePrimarySrc) {
      setUsingFallback(true);
      setError(false);
      return;
    }
    setError(true);
  };

  return (
    <div className={`rounded-lg border border-gray-200 bg-black overflow-hidden ${className}`}>
      <video
        controls
        playsInline
        preload="metadata"
        controlsList="nodownload noplaybackrate"
        className="w-full h-full"
        src={activeSrc}
        onError={handleVideoError}
      />
      {error && (
        <div className="px-2.5 py-2 text-[11px] text-amber-700 bg-amber-50 border-t border-amber-100">
          Video could not be rendered in browser. Try reprocessing once or open via direct link.
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   VOICE RECORDING HOOK
   Uses MediaRecorder with WebM (Opus) format
   + Browser SpeechRecognition for real-time live transcript
   ═══════════════════════════════════════════════════════ */
function useVoiceRecorder() {
  const [recording, setRecording] = useState(false);
  const [duration, setDuration] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState('');
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const streamRef = useRef(null);
  const recognitionRef = useRef(null);

  const startRecording = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, sampleRate: 16000, echoCancellation: true, noiseSuppression: true },
      });
      streamRef.current = stream;
      chunksRef.current = [];

      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus' : 'audio/webm',
      });
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      mediaRecorder.start(250);
      setRecording(true);
      setDuration(0);
      setLiveTranscript('');
      timerRef.current = setInterval(() => setDuration((d) => d + 1), 1000);

      // Start browser SpeechRecognition for real-time live text
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SpeechRecognition) {
        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = 'ar-TN'; // Tunisian dialect
        recognition.maxAlternatives = 1;

        let finalTranscript = '';
        recognition.onresult = (event) => {
          let interim = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const text = event.results[i][0].transcript;
            if (event.results[i].isFinal) {
              finalTranscript += text + ' ';
            } else {
              interim += text;
            }
          }
          setLiveTranscript((finalTranscript + interim).trim());
        };

        recognition.onerror = () => {}; // Silently handle — Groq Whisper is the real STT
        recognition.onend = () => {
          // Restart if still recording (browser stops after silence)
          if (mediaRecorderRef.current?.state === 'recording') {
            try { recognition.start(); } catch (_) {}
          }
        };

        try { recognition.start(); } catch (_) {}
        recognitionRef.current = recognition;
      }
    } catch (err) {
      console.error('Microphone access denied:', err);
      throw err;
    }
  }, []);

  const stopRecording = useCallback(() => {
    return new Promise((resolve) => {
      // Stop live recognition
      if (recognitionRef.current) {
        try { recognitionRef.current.abort(); } catch (_) {}
        recognitionRef.current = null;
      }

      const mr = mediaRecorderRef.current;
      if (!mr || mr.state === 'inactive') { resolve(null); return; }

      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        streamRef.current?.getTracks().forEach((t) => t.stop());
        clearInterval(timerRef.current);
        setRecording(false);
        setDuration(0);
        resolve(blob);
      };
      mr.stop();
    });
  }, []);

  const cancelRecording = useCallback(() => {
    // Stop live recognition
    if (recognitionRef.current) {
      try { recognitionRef.current.abort(); } catch (_) {}
      recognitionRef.current = null;
    }
    const mr = mediaRecorderRef.current;
    if (mr && mr.state !== 'inactive') mr.stop();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    clearInterval(timerRef.current);
    chunksRef.current = [];
    setRecording(false);
    setDuration(0);
    setLiveTranscript('');
  }, []);

  return { recording, duration, liveTranscript, startRecording, stopRecording, cancelRecording };
}

/* ═══════════════════════════════════════════════════════
   AUDIO VISUALIZER
   ═══════════════════════════════════════════════════════ */
function AudioVisualizer({ active }) {
  const [bars, setBars] = useState([4, 4, 4, 4, 4]);

  useEffect(() => {
    if (!active) { setBars([4, 4, 4, 4, 4]); return; }
    const iv = setInterval(() => {
      setBars((prev) => prev.map(() => 4 + Math.random() * 18));
    }, 120);
    return () => clearInterval(iv);
  }, [active]);

  return (
    <div className="flex items-center gap-0.5 h-6">
      {bars.map((h, i) => (
        <div key={i}
          className={`w-1 rounded-full transition-all duration-100 ${active ? 'bg-red-500' : 'bg-gray-300'}`}
          style={{ height: `${h}px` }}
        />
      ))}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   OCR RESULT PREVIEW
   ═══════════════════════════════════════════════════════ */
function OCRPreview({ result, onUseText, onClose, t }) {
  if (!result) return null;
  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Scan className="w-4 h-4 text-amber-600" />
          <span className="text-sm font-semibold text-amber-800">{t.assistant?.ocrResult || 'OCR Result'}</span>
          <span className="text-[10px] bg-amber-200 text-amber-800 px-2 py-0.5 rounded-full font-medium">
            {t.assistant?.confidence || 'Confidence'}: {result.confidence}%
          </span>
        </div>
        <button onClick={onClose} className="text-amber-400 hover:text-amber-600 cursor-pointer"><X className="w-4 h-4" /></button>
      </div>
      <div className="bg-white rounded-lg p-3 text-sm text-gray-800 max-h-40 overflow-y-auto whitespace-pre-wrap font-mono text-xs border border-amber-100">
        {result.text || (t.assistant?.noTextDetected || 'No text detected')}
      </div>
      {result.parsedSoilData && (
        <div className="bg-green-50 rounded-lg p-2.5 border border-green-100">
          <p className="text-[10px] font-bold text-green-700 mb-1.5">📊 {t.assistant?.parsedSoilData || 'Parsed Soil Data'}</p>
          <div className="grid grid-cols-3 gap-2 text-[10px]">
            {Object.entries(result.parsedSoilData).map(([key, val]) => (
              <div key={key} className="bg-white rounded px-2 py-1">
                <span className="text-gray-500">{key}:</span> <span className="font-bold text-gray-800">{val}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="flex gap-2">
        <button onClick={() => onUseText(result.text)} className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 bg-amber-600 text-white rounded-lg text-xs font-semibold hover:bg-amber-700 cursor-pointer">
          <Send className="w-3 h-3" />{t.assistant?.askAboutThis || 'Ask about this'}
        </button>
        <button onClick={() => onUseText(`Analyse this soil report and give recommendations:\n${result.text}`)} className="flex items-center gap-1.5 px-3 py-2 bg-green-600 text-white rounded-lg text-xs font-semibold hover:bg-green-700 cursor-pointer">
          <FileText className="w-3 h-3" />{t.assistant?.analyzeSoil || 'Analyze soil'}
        </button>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   RTL DETECTION — checks if text is predominantly Arabic
   ═══════════════════════════════════════════════════════ */
const isRTL = (text) => {
  if (!text) return false;
  const arabicChars = (text.match(/[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/g) || []).length;
  const latinChars = (text.match(/[a-zA-ZÀ-ÿ]/g) || []).length;
  return arabicChars > latinChars;
};

/* ═══════════════════════════════════════════════════════
   FORMATTED MARKDOWN — renders bold, italic, bullets, etc.
   ═══════════════════════════════════════════════════════ */
function FormattedMarkdown({ text }) {
  if (!text) return null;
  const rtl = isRTL(text);

  // Split into lines for block-level formatting
  const lines = text.split('\n');
  const elements = [];
  let listItems = [];

  const flushList = () => {
    if (listItems.length > 0) {
      elements.push(
        <ul key={`ul-${elements.length}`} className={`list-disc list-inside space-y-1 my-1.5 ${rtl ? 'mr-1' : 'ml-1'}`}>
          {listItems.map((li, i) => <li key={i} className="leading-relaxed">{renderInline(li)}</li>)}
        </ul>
      );
      listItems = [];
    }
  };

  // Inline formatting: **bold**, *italic*, `code`
  const renderInline = (str) => {
    const parts = [];
    // Regex: **bold** | *italic* | `code`
    const re = /(\*\*(.+?)\*\*|\*(.+?)\*|`(.+?)`)/g;
    let lastIndex = 0;
    let match;
    let k = 0;
    while ((match = re.exec(str)) !== null) {
      if (match.index > lastIndex) parts.push(str.slice(lastIndex, match.index));
      if (match[2]) parts.push(<strong key={k++} className="font-bold">{match[2]}</strong>);
      else if (match[3]) parts.push(<em key={k++} className="italic">{match[3]}</em>);
      else if (match[4]) parts.push(<code key={k++} className="bg-gray-200 text-purple-700 px-1 py-0.5 rounded text-xs font-mono">{match[4]}</code>);
      lastIndex = re.lastIndex;
    }
    if (lastIndex < str.length) parts.push(str.slice(lastIndex));
    return parts.length === 1 && typeof parts[0] === 'string' ? parts[0] : parts;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Headings: ### / ## / #
    const headingMatch = line.match(/^(#{1,3})\s+(.+)/);
    if (headingMatch) {
      flushList();
      const level = headingMatch[1].length;
      const cls = level === 1 ? 'text-base font-bold mt-2 mb-1' : level === 2 ? 'text-sm font-bold mt-1.5 mb-0.5' : 'text-sm font-semibold mt-1 mb-0.5';
      elements.push(<p key={i} className={cls}>{renderInline(headingMatch[2])}</p>);
      continue;
    }

    // Bullet points: - item or * item or • item or numbered 1. item
    const bulletMatch = line.match(/^\s*[-*•]\s+(.+)/) || line.match(/^\s*\d+\.\s+(.+)/);
    if (bulletMatch) {
      listItems.push(bulletMatch[1]);
      continue;
    }

    // Empty line
    if (line.trim() === '') {
      flushList();
      elements.push(<br key={i} />);
      continue;
    }

    // Regular paragraph
    flushList();
    elements.push(<p key={i} className="my-0.5">{renderInline(line)}</p>);
  }
  flushList();

  return <div className={`space-y-0.5 ${rtl ? 'text-right' : ''}`} dir={rtl ? 'rtl' : 'ltr'}>{elements}</div>;
}

/* ═══════════════════════════════════════════════════════
   TYPEWRITER TEXT — LLM-style streaming animation
   ═══════════════════════════════════════════════════════ */
function TypewriterText({ text, speed = 18, onDone }) {
  const [displayed, setDisplayed] = useState('');
  const indexRef = useRef(0);

  useEffect(() => {
    setDisplayed('');
    indexRef.current = 0;

    const iv = setInterval(() => {
      indexRef.current++;
      // Advance 1-3 chars per tick for a natural feel
      const step = text[indexRef.current - 1] === ' ' ? 2 : 1;
      const next = Math.min(indexRef.current + step - 1, text.length);
      indexRef.current = next;
      setDisplayed(text.slice(0, next));

      if (next >= text.length) {
        clearInterval(iv);
        onDone?.();
      }
    }, speed);

    return () => clearInterval(iv);
  }, [text]);

  return (
    <>
      <FormattedMarkdown text={displayed} />
      {displayed.length < text.length && (
        <span className="inline-block w-1.5 h-4 bg-purple-500 rounded-sm ml-0.5 animate-pulse align-middle" />
      )}
    </>
  );
}


/* ═══════════════════════════════════════════════════════
   MAIN ASSISTANT PAGE
   ═══════════════════════════════════════════════════════ */
export default function ChatAssistant() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [ttsPlaying, setTtsPlaying] = useState(null);
  const [ocrResult, setOcrResult] = useState(null);
  const [ocrProcessing, setOcrProcessing] = useState(false);
  const [kbStats, setKbStats] = useState(null);
  const [showStats, setShowStats] = useState(false);
  const [detectedLang, setDetectedLang] = useState(null);
  const [animatingMsgId, setAnimatingMsgId] = useState(null);
  const [heatmapPredictions, setHeatmapPredictions] = useState({});
  const [heatmapLoading, setHeatmapLoading] = useState({});
  const [heatmapModeByMessage, setHeatmapModeByMessage] = useState({});
  const heatmapCacheRequestsRef = useRef(new Set());
  const [selectedVideo, setSelectedVideo] = useState(null);
  const [selectedVideoPreviewUrl, setSelectedVideoPreviewUrl] = useState('');
  const [plantFollowupPlayback, setPlantFollowupPlayback] = useState({});

  const bottomRef = useRef(null);
  const fileInputRef = useRef(null);
  const videoInputRef = useRef(null);
  const voicesRef = useRef([]);
  const ttsAudioRef = useRef(null);
  const { t } = useLangStore();
  const voice = useVoiceRecorder();

  // Pre-load browser voices (async in Chrome/Edge)
  useEffect(() => {
    const loadVoices = () => { voicesRef.current = window.speechSynthesis?.getVoices() || []; };
    loadVoices();
    window.speechSynthesis?.addEventListener?.('voiceschanged', loadVoices);
    return () => window.speechSynthesis?.removeEventListener?.('voiceschanged', loadVoices);
  }, []);

  const SUGGESTIONS = [
    t.assistant?.suggestion1 || 'How to optimize irrigation for olives?',
    t.assistant?.suggestion2 || 'كيفاش نعالج مرض الزيتون؟',
    t.assistant?.suggestion3 || 'Best fertilizer schedule for wheat?',
    t.assistant?.suggestion4 || "Quand récolter les dattes Deglet Nour ?",
  ];

  useEffect(() => { loadMessages(); loadStats(); }, []);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, sending, animatingMsgId]);

  useEffect(() => {
    return () => {
      if (selectedVideoPreviewUrl) {
        URL.revokeObjectURL(selectedVideoPreviewUrl);
      }
    };
  }, [selectedVideoPreviewUrl]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setPlantFollowupPlayback((prev) => {
        const next = { ...prev };
        let changed = false;

        Object.keys(next).forEach((id) => {
          const item = next[id];
          if (!item?.isPlaying) return;
          const speed = Number(item.speed || 1);
          const delta = 0.018 * Math.max(0.5, Math.min(2, speed));
          next[id] = {
            ...item,
            progress: (Number(item.progress || 0) + delta) % 1,
          };
          changed = true;
        });

        return changed ? next : prev;
      });
    }, 60);

    return () => window.clearInterval(timer);
  }, []);

  const addPlantDetectionFollowup = (sourceMessage) => {
    const heatmap = sourceMessage?.ui?.heatmap || {};
    const summary = sourceMessage?.ui?.summary || {};
    const sourceId = sourceMessage?.id;
    if (!sourceId) return;

    const alreadyExists = messages.some(
      (entry) => entry.role === 'ASSISTANT' && entry.ui?.type === 'plant_disease_followup' && entry.ui?.sourceMessageId === sourceId,
    );
    if (alreadyExists) return;

    const followupId = `plant-followup-${sourceId}-${Date.now()}`;
    const followupMessage = {
      id: followupId,
      role: 'ASSISTANT',
      content: 'Detailed detection visualization',
      createdAt: new Date().toISOString(),
      ui: {
        type: 'plant_disease_followup',
        sourceMessageId: sourceId,
        detectionId: sourceMessage?.ui?.detectionId || sourceMessage?.ui?.summary?.id || null,
        summary,
        heatmap,
      },
    };

    setMessages((prev) => [...prev, followupMessage]);
    setPlantFollowupPlayback((prev) => ({
      ...prev,
      [followupId]: { progress: 0, isPlaying: true, speed: 1 },
    }));
  };

  const setPlantFollowupState = (messageId, patch) => {
    setPlantFollowupPlayback((prev) => ({
      ...prev,
      [messageId]: {
        progress: Number(prev[messageId]?.progress || 0),
        isPlaying: Boolean(prev[messageId]?.isPlaying),
        speed: Number(prev[messageId]?.speed || 1),
        ...patch,
      },
    }));
  };

  const loadSavedHeatmapPrediction = useCallback(async (message, modeOverride) => {
    const field = message?.ui?.field;
    const mode = modeOverride || message?.ui?.mode || 'ndvi';
    if (!field?.id || !field?.polygon?.length) return false;

    const requestKey = `${message.id}:${field.id}:${mode}`;
    if (heatmapCacheRequestsRef.current.has(requestKey)) return false;
    heatmapCacheRequestsRef.current.add(requestKey);

    try {
      const cacheKey = makeHeatmapCacheKey(field, mode);
      const cached = getCachedHeatmap(cacheKey);
      if (cached) {
        setHeatmapPredictions((prev) => ({ ...prev, [message.id]: cached }));
        return true;
      }

      const serverRes = await api.get('/assistant/heatmap-cache', { params: { fieldId: field.id, mode } });
      if (serverRes.status === 200 && serverRes.data?.cache) {
        setHeatmapPredictions((prev) => ({ ...prev, [message.id]: serverRes.data.cache }));
        try { setCachedHeatmap(cacheKey, serverRes.data.cache); } catch (_) {}
        return true;
      }
    } catch (_) {
      // No saved heatmap yet. Heavy prediction is intentionally user-triggered.
    }

    return false;
  }, []);

  const generateHeatmapPrediction = useCallback(async (message, modeOverride) => {
    const field = message?.ui?.field;
    const polygon = field?.polygon || [];
    const mode = modeOverride || message?.ui?.mode || 'ndvi';
    if (!message?.id || !field?.id || polygon.length < 3 || heatmapLoading[message.id]) return;

    const loaded = await loadSavedHeatmapPrediction(message, mode);
    if (loaded) return;

    setHeatmapLoading((prev) => ({ ...prev, [message.id]: true }));
    try {
      const lats = polygon.map((point) => point[0]);
      const lons = polygon.map((point) => point[1]);
      const minLat = Math.min(...lats);
      const maxLat = Math.max(...lats);
      const minLon = Math.min(...lons);
      const maxLon = Math.max(...lons);

      const latSpan = maxLat - minLat;
      const lonSpan = maxLon - minLon;
      const baseTileLat = 0.02;
      const midLat = (minLat + maxLat) / 2;
      const safeCos = Math.max(0.2, Math.cos((midLat * Math.PI) / 180));
      const baseTileLon = baseTileLat / safeCos;

      let tileLat = baseTileLat;
      let tileLon = baseTileLon;
      let tilesLat = Math.max(1, Math.ceil(latSpan / tileLat));
      let tilesLon = Math.max(1, Math.ceil(lonSpan / tileLon));

      const maxTiles = 12;
      const totalTiles = tilesLat * tilesLon;
      if (totalTiles > maxTiles) {
        const scale = Math.sqrt(totalTiles / maxTiles);
        tileLat = baseTileLat * scale;
        tileLon = baseTileLon * scale;
        tilesLat = Math.max(1, Math.ceil(latSpan / tileLat));
        tilesLon = Math.max(1, Math.ceil(lonSpan / tileLon));
      }

      const tileJobs = [];
      for (let row = 0; row < tilesLat; row++) {
        for (let col = 0; col < tilesLon; col++) {
          const tileLatStart = minLat + row * tileLat;
          const tileLatEnd = Math.min(maxLat, tileLatStart + tileLat);
          const tileLonStart = minLon + col * tileLon;
          const tileLonEnd = Math.min(maxLon, tileLonStart + tileLon);
          tileJobs.push({
            row,
            col,
            centerLat: (tileLatStart + tileLatEnd) / 2,
            centerLon: (tileLonStart + tileLonEnd) / 2,
            bounds: { minLat: tileLatStart, maxLat: tileLatEnd, minLon: tileLonStart, maxLon: tileLonEnd },
          });
        }
      }

      const tiles = [];
      const concurrency = 4;
      for (let index = 0; index < tileJobs.length; index += concurrency) {
        const results = await Promise.all(tileJobs.slice(index, index + concurrency).map(async (job) => {
          const { data: satelliteData } = await fetchSatelliteData(job.centerLat, job.centerLon, field);
          if (!satelliteData) return null;
          return { patch: satelliteData, row: job.row, col: job.col, bounds: job.bounds };
        }));
        tiles.push(...results.filter(Boolean));
      }

      let prediction = null;
      if (tiles.length > 0) {
        try {
          prediction = await predictFromTiles(tiles, polygon, true);
        } catch (tileError) {
          console.warn('Chat tiled heatmap prediction failed, using single-patch fallback:', tileError);
        }
      }

      if (!prediction) {
        const centerLat = (minLat + maxLat) / 2;
        const centerLon = (minLon + maxLon) / 2;
        const { data: patch } = await fetchSatelliteData(centerLat, centerLon, field);
        if (!patch) return;
        prediction = await predictFromPatch(patch, true);
      }

      if (!prediction) return;

      const normalizedPrediction = prediction.full_prediction && !prediction.prediction
        ? { ...prediction, prediction: prediction.full_prediction }
        : prediction;

      setHeatmapPredictions((prev) => ({ ...prev, [message.id]: normalizedPrediction }));
      try { setCachedHeatmap(makeHeatmapCacheKey(field, mode), normalizedPrediction); } catch (_) {}
      try { await api.post('/assistant/heatmap-cache', { fieldId: field.id, mode, cache: normalizedPrediction }); } catch (_) {}
    } catch (error) {
      console.error('Chat heatmap prediction failed:', error);
    } finally {
      setHeatmapLoading((prev) => ({ ...prev, [message.id]: false }));
    }
  }, [heatmapLoading, loadSavedHeatmapPrediction]);

  useEffect(() => {
    messages.forEach((message) => {
      if (message.role !== 'ASSISTANT' || message.ui?.type !== 'field_heatmap' || !message.ui?.field) return;
      if (heatmapPredictions[message.id] || heatmapLoading[message.id]) return;
      if (message.ui.autoGenerate) {
        generateHeatmapPrediction(message, message.ui.mode || 'ndvi');
      } else {
        loadSavedHeatmapPrediction(message, message.ui.mode || 'ndvi');
      }
    });
  }, [messages, heatmapPredictions, heatmapLoading, generateHeatmapPrediction, loadSavedHeatmapPrediction]);

  const loadMessages = async () => {
    setLoading(true);
    try {
      const res = await api.get('/assistant/messages');
      const rawMessages = res.data || [];

      const withVideoCards = rawMessages.map((message) => {
        if (message.role !== 'ASSISTANT') return message;
        if (message.ui?.type === 'cow_bcs_video' && message.ui?.videoUrl) return message;

        const match = String(message.content || '').match(/Annotated video:\s*(https?:\/\/\S+|\/media\/\S+|\/api\/assistant\/cow-video\/media\/\S+)/i);
        if (!match) return message;
        let summary = null;
        const summaryMatch = String(message.content || '').match(/Cow video summary:\s*([A-Za-z0-9_-]+)/i);
        if (summaryMatch) {
          try {
            const base64 = summaryMatch[1].replace(/-/g, '+').replace(/_/g, '/');
            const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
            summary = JSON.parse(atob(padded));
          } catch (_) {
            summary = null;
          }
        }

        return {
          ...message,
          ui: {
            type: 'cow_bcs_video',
            videoUrl: match[1],
            summary,
          },
        };
      });

      setMessages(withVideoCards);
    } catch (err) {
      console.error(err);
    }
    setLoading(false);
  };

  const loadStats = async () => {
    try { const res = await api.get('/assistant/stats'); setKbStats(res.data); } catch (_) {}
  };

  const normalizeText = (value = '') =>
    String(value)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[-_]/g, ' ')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const compactText = (value = '') => normalizeText(value).replace(/\s+/g, '');
  const toTokens = (value = '') =>
    normalizeText(value)
      .split(' ')
      .map((token) => token.trim())
      .filter((token) => token.length > 1);

  const wantsHeatmapVisual = (text = '') => {
    const value = normalizeText(text);
    return (
      value.includes('heatmap') ||
      value.includes('ndvi') ||
      value.includes('ndwi') ||
      value.includes('field') ||
      value.includes('parcelle') ||
      value.includes('champ') ||
      value.includes('carte')
    );
  };

  const inferVisualMode = (text = '') => {
    const value = normalizeText(text);
    if (value.includes('ndwi') || value.includes('water') || value.includes('moisture') || value.includes('eau')) {
      return 'ndwi';
    }
    return 'ndvi';
  };

  const chooseRequestedField = (text, fields) => {
    if (!fields?.length) return null;
    const value = normalizeText(text);
    const valueCompact = compactText(text);
    const valueTokens = new Set(toTokens(text));

    let bestField = null;
    let bestScore = -1;

    for (const field of fields) {
      const fieldName = normalizeText(field.name || '');
      const fieldNameCompact = compactText(field.name || '');
      const fieldNameTokens = toTokens(field.name || '');
      const cropType = normalizeText(field.cropType || '');

      if (!fieldName) continue;

      let score = 0;
      if (value === fieldName) score += 12;
      if (valueCompact && fieldNameCompact && (valueCompact.includes(fieldNameCompact) || fieldNameCompact.includes(valueCompact))) score += 8;
      if (value.includes(fieldName)) score += 6;
      if (fieldName.includes(value) && value.length >= 4) score += 4;
      if (cropType && value.includes(cropType)) score += 2;

      const overlap = fieldNameTokens.filter((token) => valueTokens.has(token)).length;
      score += overlap * 2;

      if (score > bestScore) {
        bestScore = score;
        bestField = field;
      }
    }

    if (!bestField) return fields.length === 1 ? fields[0] : null;
    if (bestScore <= 0 && fields.length > 1) return null;
    return bestField;
  };

  const normalizeFieldPolygon = (rawPolygon) => {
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
  };

  const hydrateHeatmapUiFromHistory = (historyMessages, fields) => {
    if (!Array.isArray(historyMessages) || historyMessages.length === 0) return [];

    return historyMessages.map((message, index) => {
      if (message.role !== 'ASSISTANT') return message;
      if (message.ui?.type === 'field_heatmap' && message.ui?.field) return message;

      const previousUserMessage = [...historyMessages.slice(0, index)]
        .reverse()
        .find((entry) => entry.role === 'USER');

      const mergedText = `${previousUserMessage?.content || ''} ${message.content || ''}`;
      if (!wantsHeatmapVisual(mergedText)) return message;

      const field = chooseRequestedField(previousUserMessage?.content || mergedText, fields)
        || chooseRequestedField(mergedText, fields);
      const polygon = normalizeFieldPolygon(field?.polygon);

      if (!field || !polygon || polygon.length < 3) {
        return message;
      }

      return {
        ...message,
        ui: {
          type: 'field_heatmap',
          mode: inferVisualMode(mergedText),
          field: {
            id: field.id,
            name: field.name,
            polygon,
            area: field.area,
            cropType: field.cropType,
            soilType: field.soilType,
            status: field.status,
            color: field.color,
            ndvi: field.ndvi,
            ndwi: field.ndwi,
          },
        },
      };
    });
  };

  const ensureHeatmapVisualPayload = async (botMessage, promptText) => {
    if (botMessage?.ui) {
      return botMessage;
    }

    if (botMessage?.ui?.type === 'field_heatmap' && botMessage?.ui?.field) {
      return botMessage;
    }

    const mergedText = `${promptText || ''} ${botMessage?.content || ''}`;
    if (!wantsHeatmapVisual(mergedText)) {
      return botMessage;
    }

    try {
      const fieldsRes = await api.get('/crops/fields');
      const fields = fieldsRes.data || [];
      const field = chooseRequestedField(promptText || mergedText, fields) || chooseRequestedField(mergedText, fields);
      const polygon = normalizeFieldPolygon(field?.polygon);
      if (!field || !polygon || polygon.length < 3) {
        return botMessage;
      }

      return {
        ...botMessage,
        ui: {
          type: 'field_heatmap',
          mode: inferVisualMode(mergedText),
          field: {
            id: field.id,
            name: field.name,
            polygon,
            area: field.area,
            cropType: field.cropType,
            soilType: field.soilType,
            status: field.status,
            color: field.color,
            ndvi: field.ndvi,
            ndwi: field.ndwi,
          },
        },
      };
    } catch (error) {
      console.error('Heatmap visual fallback failed:', error);
      return botMessage;
    }
  };

  /* ─── Send text message (RAG chat) ─── */
  const sendMessage = async (text) => {
    const msg = (text || input).trim();
    if (!msg || sending) return;

    if (selectedVideo) {
      if (String(selectedVideo.type || '').startsWith('image/')) {
        await sendPlantImageMessage(msg, selectedVideo);
      } else {
        await sendCowVideoMessage(msg, selectedVideo);
      }
      return;
    }

    setInput('');
    setSending(true);

    const tempUser = { id: Date.now(), role: 'USER', content: msg, createdAt: new Date().toISOString() };
    setMessages((prev) => [...prev, tempUser]);

    try {
      const res = await api.post('/assistant/chat', { message: msg });
      const botMessage = await ensureHeatmapVisualPayload(res.data.botMessage, msg);
      if (botMessage?.ui?.type === 'field_heatmap') {
        botMessage.ui = { ...botMessage.ui, autoGenerate: true };
      }
      setAnimatingMsgId(botMessage.id);
      setMessages((prev) => {
        const filtered = prev.filter((m) => m.id !== tempUser.id);
        return [...filtered, res.data.userMessage, botMessage];
      });
    } catch (err) {
      console.error(err);
      const errMsg = { id: Date.now() + 1, role: 'ASSISTANT', content: `❌ ${err.response?.data?.error || err.message}`, createdAt: new Date().toISOString() };
      setMessages((prev) => [...prev, errMsg]);
    }
    setSending(false);
  };

  const sendCowVideoMessage = async (messageText, videoFile) => {
    const msg = String(messageText || '').trim();
    if (!msg || !videoFile || sending) return;

    setInput('');
    setSending(true);

    const trackerId = Date.now() + 100;
    const tempUser = {
      id: Date.now(),
      role: 'USER',
      content: msg,
      createdAt: new Date().toISOString(),
      ui: {
        type: 'video_upload',
        fileName: videoFile.name,
        thumbnailUrl: selectedVideoPreviewUrl || null,
      },
    };

    const trackerMsg = {
      id: trackerId,
      role: 'ASSISTANT',
      content: 'Tracker: Uploading video…',
      createdAt: new Date().toISOString(),
      ui: {
        type: 'progress_tracker',
        status: 'uploading',
      },
    };
    setMessages((prev) => [...prev, tempUser, trackerMsg]);

    try {
      const formData = new FormData();
      formData.append('message', msg);
      formData.append('video', videoFile);

      setMessages((prev) => prev.map((m) => (
        m.id === trackerId
          ? { ...m, content: 'Tracker: Running cow detection and body condition analysis…', ui: { ...(m.ui || {}), status: 'analyzing' } }
          : m
      )));

      const res = await api.post('/assistant/cow-video', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setMessages((prev) => prev.map((m) => (
        m.id === trackerId
          ? { ...m, content: 'Tracker: Preparing farm advice...', ui: { ...(m.ui || {}), status: 'generating' } }
          : m
      )));

      const botMessage = res.data?.botMessage || {};
      setAnimatingMsgId(botMessage.id);
      setMessages((prev) => {
        const filtered = prev.filter((m) => m.id !== tempUser.id && m.id !== trackerId);
        return [
          ...filtered,
          {
            ...res.data.userMessage,
            ui: {
              type: 'video_upload',
              fileName: videoFile.name,
              thumbnailUrl: selectedVideoPreviewUrl || null,
            },
          },
          botMessage,
        ];
      });
      if (selectedVideoPreviewUrl) {
        URL.revokeObjectURL(selectedVideoPreviewUrl);
      }
      setSelectedVideoPreviewUrl('');
      setSelectedVideo(null);
      if (videoInputRef.current) {
        videoInputRef.current.value = '';
      }
    } catch (err) {
      console.error(err);
      setMessages((prev) => prev.map((m) => (
        m.id === trackerId
          ? { ...m, content: `Tracker: Failed - ${err.response?.data?.error || err.message}`, ui: { ...(m.ui || {}), status: 'failed' } }
          : m
      )));
      const errMsg = {
        id: Date.now() + 1,
        role: 'ASSISTANT',
        content: `❌ ${err.response?.data?.error || err.message}`,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, errMsg]);
      if (selectedVideoPreviewUrl) {
        URL.revokeObjectURL(selectedVideoPreviewUrl);
      }
      setSelectedVideoPreviewUrl('');
      setSelectedVideo(null);
      if (videoInputRef.current) {
        videoInputRef.current.value = '';
      }
    }
    setSending(false);
  };

  const sendPlantImageMessage = async (messageText, imageFile) => {
    const msg = String(messageText || '').trim();
    if (!msg || !imageFile || sending) return;

    setInput('');
    setSending(true);

    const trackerId = Date.now() + 100;
    const tempUser = {
      id: Date.now(),
      role: 'USER',
      content: msg,
      createdAt: new Date().toISOString(),
      ui: {
        type: 'image_upload',
        fileName: imageFile.name,
        thumbnailUrl: selectedVideoPreviewUrl || null,
      },
    };

    const trackerMsg = {
      id: trackerId,
      role: 'ASSISTANT',
      content: 'Tracker: Uploading image…',
      createdAt: new Date().toISOString(),
      ui: {
        type: 'progress_tracker',
        status: 'uploading',
      },
    };
    setMessages((prev) => [...prev, tempUser, trackerMsg]);

    try {
      const formData = new FormData();
      formData.append('message', msg);
      formData.append('image', imageFile);

      setMessages((prev) => prev.map((m) => (
        m.id === trackerId
          ? { ...m, content: 'Tracker: Running plant disease analysis…', ui: { ...(m.ui || {}), status: 'analyzing' } }
          : m
      )));

      const res = await api.post('/assistant/plant-image', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setMessages((prev) => prev.map((m) => (
        m.id === trackerId
          ? { ...m, content: 'Tracker: Preparing farm advice...', ui: { ...(m.ui || {}), status: 'generating' } }
          : m
      )));

      const botMessage = res.data?.botMessage || {};
      setAnimatingMsgId(botMessage.id);
      setMessages((prev) => {
        const filtered = prev.filter((m) => m.id !== tempUser.id && m.id !== trackerId);
        return [
          ...filtered,
          {
            ...res.data.userMessage,
            ui: {
              type: 'image_upload',
              fileName: imageFile.name,
              thumbnailUrl: selectedVideoPreviewUrl || null,
            },
          },
          botMessage,
        ];
      });

      if (selectedVideoPreviewUrl) {
        URL.revokeObjectURL(selectedVideoPreviewUrl);
      }
      setSelectedVideoPreviewUrl('');
      setSelectedVideo(null);
      if (videoInputRef.current) {
        videoInputRef.current.value = '';
      }
    } catch (err) {
      console.error(err);
      setMessages((prev) => prev.map((m) => (
        m.id === trackerId
          ? { ...m, content: `Tracker: Failed - ${err.response?.data?.error || err.message}`, ui: { ...(m.ui || {}), status: 'failed' } }
          : m
      )));
      const errMsg = {
        id: Date.now() + 1,
        role: 'ASSISTANT',
        content: `❌ ${err.response?.data?.error || err.message}`,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, errMsg]);
      if (selectedVideoPreviewUrl) {
        URL.revokeObjectURL(selectedVideoPreviewUrl);
      }
      setSelectedVideoPreviewUrl('');
      setSelectedVideo(null);
      if (videoInputRef.current) {
        videoInputRef.current.value = '';
      }
    }
    setSending(false);
  };

  /* ─── Voice record toggle ─── */
  const handleVoiceToggle = async () => {
    if (voice.recording) {
      // Stop → use browser live transcript directly as prompt
      const transcript = voice.liveTranscript?.trim();
      await voice.stopRecording();
      setDetectedLang('ar');

      if (!transcript) return;
      await sendMessage(transcript);
    } else {
      try { await voice.startRecording(); } catch (_) {}
    }
  };

  /* ─── Full voice pipeline: live transcript → AI → speech ─── */
  const handleVoiceChat = async () => {
    if (!voice.recording) return;
    const transcript = voice.liveTranscript?.trim();
    await voice.stopRecording();
    setDetectedLang('ar');

    if (!transcript) return;
    setSending(true);
    try {
      const tempUser = { id: Date.now(), role: 'USER', content: transcript, createdAt: new Date().toISOString() };
      setMessages((prev) => [...prev, tempUser]);

      const res = await api.post('/assistant/chat', { message: transcript });
      const botMessage = await ensureHeatmapVisualPayload(res.data.botMessage, transcript);
      if (botMessage?.ui?.type === 'field_heatmap') {
        botMessage.ui = { ...botMessage.ui, autoGenerate: true };
      }

      setAnimatingMsgId(botMessage.id);
      setMessages((prev) => {
        const filtered = prev.filter((m) => m.id !== tempUser.id);
        return [...filtered, res.data.userMessage, botMessage];
      });

      // Play audio response (auto-picks best TTS engine)
      if (botMessage?.content) {
        speakText(stripAssistantResultMarkers(botMessage.content), botMessage.id);
      }
    } catch (err) {
      console.error('Voice-chat error:', err);
      const errMsg = { id: Date.now() + 1, role: 'ASSISTANT', content: `❌ ${err.response?.data?.error || err.message}`, createdAt: new Date().toISOString() };
      setMessages((prev) => [...prev, errMsg]);
    }
    setSending(false);
  };

  /* ─── Strip markdown for TTS (remove **, *, #, -, `, etc.) ─── */
  const stripMarkdown = (md) => {
    return md
      .replace(/```[\s\S]*?```/g, '')       // code blocks
      .replace(/`([^`]+)`/g, '$1')           // inline code
      .replace(/\*\*(.+?)\*\*/g, '$1')       // **bold**
      .replace(/\*(.+?)\*/g, '$1')           // *italic*
      .replace(/^#{1,3}\s+/gm, '')           // ### headings
      .replace(/^\s*[-*•]\s+/gm, '')         // bullet points
      .replace(/^\s*\d+\.\s+/gm, '')         // numbered lists
      .replace(/---+/g, '')                  // horizontal rules
      .replace(/\n{2,}/g, '\n')              // collapse blank lines
      .trim();
  };

  /* ─── Detect TTS language from text ─── */
  const detectTTSLang = (text) => {
    const arabicCount = (text.match(/[\u0600-\u06FF]/g) || []).length;
    const latinCount = (text.match(/[a-zA-Z\u00C0-\u00FF]/g) || []).length;
    if (arabicCount > latinCount) return 'ar';
    const hasFrench = /[àâçéèêëîïôùûüÿ]|\b(les?|des?|une?|est|pour|dans|avec|sur|qui|que|cette?)\b/i.test(text);
    return hasFrench ? 'fr' : 'en';
  };

  /* ─── Check if browser has a voice for a language ─── */
  const hasNativeVoice = (lang) => {
    return voicesRef.current.some(v => v.lang.startsWith(lang));
  };

  /* ─── Split text into chunks for Google TTS (max ~190 chars, split at sentence/word) ─── */
  const splitIntoChunks = (text, maxLen = 190) => {
    const chunks = [];
    let remaining = text;
    while (remaining.length > 0) {
      if (remaining.length <= maxLen) {
        chunks.push(remaining.trim());
        break;
      }
      // Try to split at sentence boundary
      let splitAt = -1;
      for (const sep of ['. ', '، ', '۔ ', '\n', ', ', ' ']) {
        const idx = remaining.lastIndexOf(sep, maxLen);
        if (idx > maxLen * 0.3) { splitAt = idx + sep.length; break; }
      }
      if (splitAt <= 0) splitAt = remaining.lastIndexOf(' ', maxLen);
      if (splitAt <= 0) splitAt = maxLen;
      chunks.push(remaining.slice(0, splitAt).trim());
      remaining = remaining.slice(splitAt);
    }
    return chunks.filter(c => c.length > 0);
  };

  /* ─── Play via backend TTS proxy (Google Translate, supports Arabic) ─── */
  const playProxyTTS = async (text, lang) => {
    const chunks = splitIntoChunks(text);
    for (const chunk of chunks) {
      await new Promise((resolve) => {
        const params = new URLSearchParams({ text: chunk, lang });
        const audio = new Audio(`/api/assistant/tts?${params}`);
        ttsAudioRef.current = audio;
        audio.playbackRate = 0.9;
        audio.onended = resolve;
        audio.onerror = () => {
          console.warn('TTS proxy failed for chunk, trying native fallback');
          // Fallback to native SpeechSynthesis for this chunk
          const u = new SpeechSynthesisUtterance(chunk);
          u.lang = lang === 'ar' ? 'ar-SA' : lang === 'fr' ? 'fr-FR' : 'en-US';
          u.rate = 0.9;
          u.onend = resolve;
          u.onerror = resolve;
          window.speechSynthesis.speak(u);
        };
        audio.play().catch(() => {
          // Also fallback on play() rejection
          const u = new SpeechSynthesisUtterance(chunk);
          u.lang = lang === 'ar' ? 'ar-SA' : lang === 'fr' ? 'fr-FR' : 'en-US';
          u.rate = 0.9;
          u.onend = resolve;
          u.onerror = resolve;
          window.speechSynthesis.speak(u);
        });
      });
    }
  };

  /* ─── Play via native browser SpeechSynthesis ─── */
  const playNativeTTS = (text, lang) => {
    return new Promise((resolve) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = lang === 'fr' ? 'fr-FR' : lang === 'ar' ? 'ar-SA' : 'en-US';
      utterance.rate = 0.95;
      utterance.pitch = 1;
      const preferred = voicesRef.current.find(v => v.lang === utterance.lang)
        || voicesRef.current.find(v => v.lang.startsWith(lang));
      if (preferred) utterance.voice = preferred;
      utterance.onend = resolve;
      utterance.onerror = resolve;
      window.speechSynthesis.speak(utterance);
    });
  };

  /* ─── Stop any playing TTS ─── */
  const stopTTS = () => {
    window.speechSynthesis.cancel();
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current.src = '';
      ttsAudioRef.current = null;
    }
  };

  /* ─── Unified speak function: auto-picks best TTS engine ─── */
  const speakText = async (text, messageId) => {
    const cleanText = stripMarkdown(text);
    const lang = detectTTSLang(cleanText);
    setTtsPlaying(messageId);
    try {
      // For Arabic: use proxy TTS (Google via backend, always works)
      // For others: prefer native, fallback to proxy
      if (lang === 'ar') {
        await playProxyTTS(cleanText, lang);
      } else if (hasNativeVoice(lang)) {
        await playNativeTTS(cleanText, lang);
      } else {
        await playProxyTTS(cleanText, lang);
      }
    } catch (err) {
      console.warn('TTS error:', err);
    }
    setTtsPlaying(null);
  };

  /* ─── TTS: read a message aloud ─── */
  const playTTS = (messageId, text) => {
    if (ttsPlaying === messageId) {
      stopTTS();
      setTtsPlaying(null);
      return;
    }
    stopTTS();
    speakText(text, messageId);
  };

  /* ─── OCR: capture image ─── */
  const handleOCR = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setOcrProcessing(true);
    setOcrResult(null);
    try {
      const formData = new FormData();
      formData.append('image', file);
      formData.append('languages', 'ara,fra');
      const res = await api.post('/assistant/ocr', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setOcrResult(res.data);
    } catch (err) { console.error('OCR error:', err); }
    setOcrProcessing(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  /* ─── Clear history ─── */
  const clearHistory = async () => {
    try { await api.delete('/assistant/messages'); setMessages([]); } catch (err) { console.error(err); }
  };

  /* ─── Seed knowledge base ─── */
  const seedKB = async () => {
    try { await api.post('/assistant/seed-kb'); loadStats(); } catch (err) { console.error(err); }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  };

  const formatTime = (s) => `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;

  const setHeatmapMode = (messageId, mode) => {
    setHeatmapModeByMessage((prev) => ({ ...prev, [messageId]: mode }));
  };

  const renderMessageHeatmap = (message) => {
    if (message.role !== 'ASSISTANT') return null;
    if (message.ui?.type !== 'field_heatmap' || !message.ui?.field) return null;

    const defaultMode = message.ui.mode === 'ndwi' ? 'ndwi' : 'ndvi';
    const mode = heatmapModeByMessage[message.id] || defaultMode;
    const field = message.ui.field;
    const prediction = heatmapPredictions[message.id] || null;
    const loadingPrediction = !!heatmapLoading[message.id];
    const modeButtons = [
      { key: 'ndvi', label: 'NDVI' },
      { key: 'ndwi', label: 'NDWI' },
      { key: 'soil', label: 'SOIL' },
      { key: 'risk', label: 'RISK' },
    ];

    return (
      <div className="mt-2 bg-white rounded-xl border border-gray-200 p-2.5">
        <div className="mb-2 px-0.5 flex items-center justify-between">
          <p className="text-[11px] font-semibold text-gray-700">
            {field.name} · {mode.toUpperCase()} heatmap
          </p>
          <span className="text-[10px] text-gray-400">
            {loadingPrediction ? 'Analyzing...' : field.cropType || '—'}
          </span>
        </div>

        <div className="mb-2 flex items-center gap-1.5">
          {modeButtons.map((btn) => (
            <button
              key={`${message.id}-${btn.key}`}
              onClick={() => setHeatmapMode(message.id, btn.key)}
              className={`px-2 py-1 rounded-md text-[10px] font-semibold border transition ${
                mode === btn.key
                  ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                  : 'bg-gray-50 text-gray-500 border-gray-200 hover:bg-gray-100'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <div className="h-56 relative">
          <FieldHeatmap
            field={field}
            mode={mode}
            predictions={prediction}
            isLoading={loadingPrediction}
            t={t}
          />
          {!prediction && !loadingPrediction && (
            <div className="absolute inset-0 flex items-center justify-center bg-white/75 backdrop-blur-[1px]">
              <button
                type="button"
                onClick={() => generateHeatmapPrediction(message, mode)}
                className="rounded-lg bg-green-600 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-green-700"
              >
                Generate field map
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderWeatherCard = (message) => {
    if (message.role !== 'ASSISTANT' || message.ui?.type !== 'weather_visual') return null;
    const current = message.ui.current || {};
    const forecast = Array.isArray(message.ui.forecast) ? message.ui.forecast.slice(0, 5) : [];
    const maxRain = Math.max(1, ...forecast.map((day) => Number(day.rainfall || 0)));

    return (
      <div className="mt-2 overflow-hidden rounded-xl border border-sky-100 bg-white">
        <div className="bg-gradient-to-r from-sky-500 to-cyan-500 p-3 text-white">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold text-white/80">Weather outlook</p>
              <p className="text-sm font-bold">{message.ui.farm?.name || 'Farm'} · {message.ui.farm?.location || 'Live conditions'}</p>
            </div>
            <CloudSun className="h-7 w-7 text-white/90" />
          </div>
          <div className="mt-3 flex items-end gap-2">
            <span className="text-4xl font-bold">{Number(current.temperature || 0).toFixed(1)}°</span>
            <div className="pb-1">
              <p className="text-sm font-semibold">{current.condition || 'Current weather'}</p>
              <p className="text-[11px] text-white/75">{current.recordedAt ? new Date(current.recordedAt).toLocaleString('fr-FR', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : 'Live'}</p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2 text-center text-[10px]">
            <div><Droplets className="mx-auto mb-1 h-4 w-4" /><b>{Number(current.humidity || 0).toFixed(0)}%</b><p className="text-white/70">Humidity</p></div>
            <div><Wind className="mx-auto mb-1 h-4 w-4" /><b>{Number(current.windSpeed || 0).toFixed(1)}</b><p className="text-white/70">km/h</p></div>
            <div><CloudSun className="mx-auto mb-1 h-4 w-4" /><b>{Number(current.rainfall || 0).toFixed(1)}</b><p className="text-white/70">mm rain</p></div>
            <div><Sun className="mx-auto mb-1 h-4 w-4" /><b>{Number(current.uvIndex || 0).toFixed(1)}</b><p className="text-white/70">UV</p></div>
          </div>
        </div>

        {forecast.length > 0 && (
          <div className="grid grid-cols-5 gap-1 p-2">
            {forecast.map((day) => (
              <div key={day.recordedAt} className="rounded-lg bg-slate-50 p-2 text-center">
                <p className="text-[10px] font-semibold text-slate-500">{new Date(day.recordedAt).toLocaleDateString('fr-FR', { weekday: 'short' })}</p>
                <p className="mt-1 text-sm font-bold text-slate-900">{Number(day.temperature || 0).toFixed(0)}°</p>
                <div className="mt-2 h-10 rounded bg-sky-100 flex items-end overflow-hidden">
                  <div className="w-full bg-sky-400" style={{ height: `${Math.max(8, (Number(day.rainfall || 0) / maxRain) * 100)}%` }} />
                </div>
                <p className="mt-1 text-[10px] text-sky-700">{Number(day.rainfall || 0).toFixed(1)}mm</p>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderResourceCard = (message) => {
    if (message.role !== 'ASSISTANT' || message.ui?.type !== 'resource_visual') return null;
    const summary = Array.isArray(message.ui.summary) ? message.ui.summary : [];
    const latest = Array.isArray(message.ui.latestResources) ? message.ui.latestResources.slice(0, 4) : [];
    const rec = message.ui.recommendation?.recommendation || null;
    const recommended = rec?.recommended || null;
    const dosage = rec?.dosage || null;
    const maxCost = Math.max(1, ...summary.map((row) => Number(row.totalCost || 0)));

    return (
      <div className="mt-2 rounded-xl border border-emerald-100 bg-white p-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold text-emerald-700">Resource management</p>
            <p className="text-sm font-bold text-slate-900">{message.ui.farm?.name || 'Farm'} · {Number(message.ui.totalCost || 0).toFixed(2)} TND recorded</p>
          </div>
          <Package className="h-6 w-6 text-emerald-600" />
        </div>

        {recommended && (
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2">
              <p className="text-emerald-700">Recommended fertilizer</p>
              <p className="mt-1 font-bold text-emerald-950">{recommended.type}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
              <p className="text-slate-500">Estimated cost</p>
              <p className="mt-1 font-bold text-slate-900">{Number(recommended.estimated_total_cost_tnd || 0).toFixed(2)} TND</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
              <p className="text-slate-500">Confidence</p>
              <p className="mt-1 font-bold text-slate-900">{(Number(recommended.confidence || 0) * 100).toFixed(1)}%</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
              <p className="text-slate-500">Application</p>
              <p className="mt-1 font-bold text-slate-900">{recommended.application_method || 'Field application'}</p>
            </div>
          </div>
        )}

        {dosage && (
          <div className="mt-2 grid grid-cols-3 gap-2 text-center text-[11px]">
            {[
              ['N', dosage.nitrogen_kg_ha],
              ['P', dosage.phosphorus_kg_ha],
              ['K', dosage.potassium_kg_ha],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-slate-100 bg-white p-2">
                <p className="font-bold text-slate-900">{Number(value || 0).toFixed(1)} kg/ha</p>
                <p className="text-slate-500">{label} dose</p>
              </div>
            ))}
          </div>
        )}

        {summary.length > 0 && (
          <div className="mt-3 space-y-2">
            {summary.slice(0, 5).map((row) => (
              <div key={row.type}>
                <div className="mb-1 flex justify-between text-[10px] text-slate-500">
                  <span>{formatLabel(row.type)}</span>
                  <span>{Number(row.totalCost || 0).toFixed(0)} TND</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.max(5, (Number(row.totalCost || 0) / maxCost) * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>
        )}

        {latest.length > 0 && (
          <div className="mt-3 rounded-lg border border-slate-100">
            {latest.map((item) => (
              <div key={item.id} className="flex items-center justify-between border-b border-slate-100 px-2 py-1.5 text-[11px] last:border-b-0">
                <span className="font-medium text-slate-700">{item.name || formatLabel(item.type)}</span>
                <span className="text-slate-500">{Number(item.totalCost || 0).toFixed(2)} TND</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderPlantDiseaseCard = (message) => {
    if (message.role !== 'ASSISTANT') return null;
    if (message.ui?.type !== 'plant_disease' || !(message.ui?.heatmap || message.ui?.summary)) return null;

    const heatmap = message.ui.heatmap || {};
    const summary = message.ui.summary || {};
    const topLabel = summary.label || summary.disease || message.ui.top_label || '';
    const confidence = Number(summary.confidence ?? summary.score ?? 0);
    const affected = Number(summary.affected_percent ?? summary.affected ?? 0);
    const hasFollowupAssets = Boolean(
      (heatmap.input_base64 || heatmap.input_url || heatmap.overlay_base64 || heatmap.overlay_url)
      && (heatmap.transparent_base64 || heatmap.transparent_url || heatmap.overlay_base64 || heatmap.overlay_url),
    );

    // deep link support: backend may set detectionId, result_id, resultUrl or result_url
    const detectionId = message.ui?.detectionId || message.ui?.detection_id || message.ui?.result_id || message.ui?.resultId;
    const resultUrl = message.ui?.resultUrl || message.ui?.result_url || (detectionId ? `/diseases?detectionId=${encodeURIComponent(detectionId)}` : null);

    return (
      <div className="mt-2 bg-white rounded-xl border border-gray-200 p-2.5">
        <div className="mb-2 px-0.5 flex items-center justify-between">
          <p className="text-[11px] font-semibold text-gray-700">Plant disease analysis</p>
          <span className="text-[10px] text-gray-400">Leaf health view</span>
        </div>

        <div className="mb-2 grid grid-cols-2 gap-2">
          <div className="h-36 bg-gray-50 rounded-md border border-gray-100 overflow-hidden flex items-center justify-center">
            {heatmap.overlay_base64 ? (
              <img src={heatmap.overlay_base64} alt="heatmap" className="h-full w-full object-cover" />
            ) : heatmap.overlay_url ? (
              <img src={heatmap.overlay_url} alt="heatmap" className="h-full w-full object-cover" />
            ) : heatmap.url ? (
              <img src={heatmap.url} alt="heatmap" className="h-full w-full object-contain" />
            ) : (
              <div className="text-xs text-gray-400">No heatmap image</div>
            )}
          </div>

          <div className="text-sm text-gray-700">
            <div className="font-semibold text-gray-900">{formatLabel(topLabel || 'No disease detected')}</div>
            <div className="mt-1 text-xs text-gray-500">Confidence: {Number.isFinite(confidence) ? `${(confidence * 100).toFixed(1)}%` : 'n/a'}</div>
            <div className="mt-2 text-xs text-gray-500">Affected area: {Number.isFinite(affected) ? `${affected.toFixed(2)}%` : 'n/a'}</div>

            <div className="mt-3 grid gap-2">
              {hasFollowupAssets ? (
                <button
                  type="button"
                  onClick={() => addPlantDetectionFollowup(message)}
                  className="inline-flex items-center justify-center gap-2 rounded-md border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
                >
                  Open detection result
                </button>
              ) : resultUrl ? (
                <a href={resultUrl} className="inline-flex items-center justify-center gap-2 rounded-md border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50">Open detection result</a>
              ) : (
                <a href="/diseases" className="inline-flex items-center justify-center gap-2 rounded-md border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50">Open disease tool</a>
              )}

              {heatmap.original_url && (
                <a href={heatmap.original_url} target="_blank" rel="noreferrer" className="text-xs text-indigo-600 hover:underline">Open original image</a>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderPlantDiseaseFollowupCard = (message) => {
    if (message.role !== 'ASSISTANT') return null;
    if (message.ui?.type !== 'plant_disease_followup') return null;

    const heatmap = message.ui?.heatmap || {};
    const summary = message.ui?.summary || {};
    const baseSrc = heatmap.input_base64 || heatmap.input_url || heatmap.overlay_base64 || heatmap.overlay_url || '';
    const overlaySrc = heatmap.transparent_base64 || heatmap.transparent_url || heatmap.overlay_base64 || heatmap.overlay_url || '';

    if (!baseSrc || !overlaySrc) {
      return (
        <div className="mt-2 bg-white rounded-xl border border-gray-200 p-2.5 text-xs text-gray-500">
          Detailed detection media is unavailable for this result.
        </div>
      );
    }

    const state = plantFollowupPlayback[message.id] || { progress: 0, isPlaying: true, speed: 1 };
    const progress = Number(state.progress || 0);
    const speed = Number(state.speed || 1);
    const isPlaying = Boolean(state.isPlaying);

    return (
      <div className="mt-2 bg-white rounded-xl border border-gray-200 p-2.5">
        <div className="mb-2 px-0.5 flex items-center justify-between">
          <p className="text-[11px] font-semibold text-gray-700">Detection result details</p>
          <span className="text-[10px] text-gray-400">{formatLabel(summary?.disease || summary?.label || 'n/a')}</span>
        </div>

        <div className="h-52 rounded-lg border border-gray-100 overflow-hidden bg-gray-50 relative">
          <img src={baseSrc} alt="Plant input" className="h-full w-full object-cover" />
          <img
            src={overlaySrc}
            alt="Plant heatmap animation"
            className="absolute inset-0 h-full w-full object-cover"
            style={{
              opacity: 0.92,
              clipPath: `inset(0 ${100 - progress * 100}% 0 0)`,
              transition: 'clip-path 60ms linear',
            }}
          />
        </div>

        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPlantFollowupState(message.id, { isPlaying: !isPlaying })}
              className="rounded-md border border-gray-200 px-2.5 py-1 text-[11px] font-medium text-gray-700 hover:bg-gray-50"
            >
              {isPlaying ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              onClick={() => setPlantFollowupState(message.id, { progress: 0, isPlaying: true })}
              className="rounded-md border border-gray-200 px-2.5 py-1 text-[11px] font-medium text-gray-700 hover:bg-gray-50"
            >
              Restart
            </button>
          </div>

          <div className="flex items-center gap-1">
            {[0.75, 1, 1.5].map((opt) => (
              <button
                key={`${message.id}-speed-${opt}`}
                type="button"
                onClick={() => setPlantFollowupState(message.id, { speed: opt })}
                className={`rounded-md border px-2 py-1 text-[10px] font-semibold ${Math.abs(speed - opt) < 0.01 ? 'border-indigo-200 bg-indigo-50 text-indigo-700' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}
              >
                {opt}x
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const renderCowVideoCard = (message) => {
    if (message.role !== 'ASSISTANT') return null;
    if (message.ui?.type !== 'cow_bcs_video' || !message.ui?.videoUrl) return null;

    const summary = message.ui.summary || null;
    const tracks = Array.isArray(summary?.tracks) ? summary.tracks : [];
    const avgAge = Number.isFinite(Number(summary?.avg_age_years))
      ? `${Number(summary.avg_age_years).toFixed(1)}y`
      : 'n/a';
    const dominantAnimal = summary?.dominant_animal_type || 'n/a';
    const dominantBreed = summary?.dominant_breed || 'n/a';
    const dominantCondition = summary?.dominant_bcs_classification || summary?.dominant_label || summary?.dominant_bcs || 'n/a';
    const asPercent = (value) => (
      Number.isFinite(Number(value)) ? `${(Number(value) * 100).toFixed(1)}%` : 'n/a'
    );

    return (
      <div className="mt-2 bg-white rounded-xl border border-gray-200 p-2.5">
        <div className="mb-2 px-0.5 flex items-center justify-between">
          <p className="text-[11px] font-semibold text-gray-700">Cow health video analysis</p>
          <span className="text-[10px] text-gray-400">Saved result</span>
        </div>

        <LightweightVideoPlayer
          src={message.ui.videoUrl}
          fallbackSrc={message.ui.originalVideoUrl || message.ui.localVideoUrl || ''}
        />

        {summary && (
          <div className="mt-2 grid grid-cols-2 gap-2 text-[10px]">
            <div className="bg-gray-50 border border-gray-200 rounded-md px-2 py-1.5 text-gray-600">
              Animal: <span className="font-semibold text-gray-800">{dominantAnimal}</span>
            </div>
            <div className="bg-gray-50 border border-gray-200 rounded-md px-2 py-1.5 text-gray-600">
              Condition: <span className="font-semibold text-gray-800">{dominantCondition}</span>
            </div>
            <div className="bg-gray-50 border border-gray-200 rounded-md px-2 py-1.5 text-gray-600">
              Tracked cows: <span className="font-semibold text-gray-800">{summary.tracked_cows ?? 0}</span>
            </div>
            <div className="bg-gray-50 border border-gray-200 rounded-md px-2 py-1.5 text-gray-600">
              Breed: <span className="font-semibold text-gray-800">{dominantBreed}</span>
            </div>
            <div className="bg-gray-50 border border-gray-200 rounded-md px-2 py-1.5 text-gray-600 col-span-2">
              Avg age: <span className="font-semibold text-gray-800">{avgAge}</span>
            </div>
            <div className="bg-gray-50 border border-gray-200 rounded-md px-2 py-1.5 text-gray-600 col-span-2">
              Confidence: <span className="font-semibold text-gray-800">{asPercent(summary.dominant_confidence || 0)}</span>
            </div>
          </div>
        )}

        {tracks.length > 0 && (
          <div className="mt-2 border border-gray-200 rounded-md overflow-hidden">
            <div className="px-2 py-1.5 bg-gray-50 border-b border-gray-200 text-[10px] font-semibold text-gray-700">
              Per-track summary ({tracks.length})
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full text-[10px]">
                <thead className="bg-white text-gray-500 border-b border-gray-100">
                  <tr>
                    <th className="px-2 py-1.5 text-left font-semibold">Track</th>
                    <th className="px-2 py-1.5 text-left font-semibold">Animal</th>
                    <th className="px-2 py-1.5 text-left font-semibold">Animal conf</th>
                    <th className="px-2 py-1.5 text-left font-semibold">Condition</th>
                    <th className="px-2 py-1.5 text-left font-semibold">Condition conf</th>
                    <th className="px-2 py-1.5 text-left font-semibold">Breed</th>
                    <th className="px-2 py-1.5 text-left font-semibold">Breed conf</th>
                    <th className="px-2 py-1.5 text-left font-semibold">Age</th>
                  </tr>
                </thead>
                <tbody>
                  {tracks.map((track) => {
                    const isCow = String(track?.animal_type || '').toLowerCase() === 'cow';
                    return (
                      <tr key={`${message.id}-track-${track?.track_id}`} className="border-b last:border-b-0 border-gray-100 text-gray-700">
                        <td className="px-2 py-1.5 font-semibold">#{track?.track_id ?? 'n/a'}</td>
                        <td className="px-2 py-1.5">{track?.animal_type || 'unknown'}</td>
                        <td className="px-2 py-1.5">{asPercent(track?.animal_confidence)}</td>
                        <td className="px-2 py-1.5">{isCow ? (track?.bcs_classification || track?.bcs_name || track?.bcs || 'n/a') : '—'}</td>
                        <td className="px-2 py-1.5">{isCow ? asPercent(track?.bcs_confidence) : '—'}</td>
                        <td className="px-2 py-1.5">{isCow ? (track?.breed || 'n/a') : '—'}</td>
                        <td className="px-2 py-1.5">{isCow ? asPercent(track?.breed_confidence) : '—'}</td>
                        <td className="px-2 py-1.5">
                          {isCow && Number.isFinite(Number(track?.age_years)) ? `${Number(track.age_years).toFixed(1)}y` : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderUserVideoCard = (message) => {
    if (message.role !== 'USER') return null;
    if (message.ui?.type !== 'video_upload') return null;

    return (
      <div className="mt-2 bg-white/95 rounded-xl border border-gray-200 p-2.5">
        <div className="mb-2 px-0.5 flex items-center justify-between">
          <p className="text-[11px] font-semibold text-gray-700">Uploaded video</p>
          <span className="text-[10px] text-gray-400 truncate max-w-[180px]">{message.ui.fileName || 'video'}</span>
        </div>
        {message.ui.thumbnailUrl ? (
          <LightweightVideoPlayer src={message.ui.thumbnailUrl} />
        ) : (
          <div className="h-24 rounded-lg border border-gray-200 bg-gray-50 flex items-center justify-center text-[11px] text-gray-500">
            Video uploaded
          </div>
        )}
      </div>
    );
  };

  const renderUserImageCard = (message) => {
    if (message.role !== 'USER') return null;
    if (message.ui?.type !== 'image_upload') return null;

    return (
      <div className="mt-2 bg-white/95 rounded-xl border border-gray-200 p-2.5">
        <div className="mb-2 px-0.5 flex items-center justify-between">
          <p className="text-[11px] font-semibold text-gray-700">Uploaded image</p>
          <span className="text-[10px] text-gray-400 truncate max-w-[180px]">{message.ui.fileName || 'image'}</span>
        </div>
        {message.ui.thumbnailUrl ? (
          <div className="h-40 rounded-lg border border-gray-200 bg-gray-50 overflow-hidden">
            <img src={message.ui.thumbnailUrl} alt={message.ui.fileName || 'image'} className="w-full h-full object-cover" />
          </div>
        ) : (
          <div className="h-24 rounded-lg border border-gray-200 bg-gray-50 flex items-center justify-center text-[11px] text-gray-500">
            Image uploaded
          </div>
        )}
      </div>
    );
  };

  const renderTrackerCard = (message) => {
    if (message.role !== 'ASSISTANT') return null;
    if (message.ui?.type !== 'progress_tracker') return null;

    const status = message.ui?.status || 'running';
    const statusClass =
      status === 'failed'
        ? 'text-red-600 border-red-200 bg-red-50'
        : 'text-indigo-600 border-indigo-200 bg-indigo-50';

    return (
      <div className={`mt-2 rounded-lg border px-2.5 py-2 text-[11px] font-medium ${statusClass}`}>
        {message.content}
      </div>
    );
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-purple-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-[calc(100vh-7rem)]">
      {/* ═══ Header ═══ */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 bg-gradient-to-br from-purple-500 to-indigo-600 rounded-2xl flex items-center justify-center shadow-lg shadow-purple-500/25">
            <Brain className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
              {t.assistant?.title || 'AI Agricultural Assistant'}
              <span className="text-[9px] bg-gradient-to-r from-purple-500 to-indigo-500 text-white px-2 py-0.5 rounded-full font-bold tracking-wide">FARM SUPPORT</span>
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">{t.assistant?.subtitle || 'Ask questions, scan documents, and review saved farm analysis.'}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {detectedLang && (
            <div className="flex items-center gap-1 px-2.5 py-1 bg-indigo-50 rounded-lg border border-indigo-100">
              <Languages className="w-3 h-3 text-indigo-500" />
              <span className="text-[10px] font-semibold text-indigo-700 uppercase">{detectedLang}</span>
            </div>
          )}
          <button onClick={() => setShowStats(!showStats)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-gray-500 bg-gray-50 rounded-lg hover:bg-gray-100 cursor-pointer border border-gray-200">
            <Database className="w-3.5 h-3.5" />
            <span className="font-bold">{kbStats?.knowledgeBase?.count || 0}</span>
            <span className="text-gray-400">{t.assistant?.docs || 'docs'}</span>
          </button>
          {messages.length > 0 && (
            <button onClick={clearHistory}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-red-600 bg-red-50 rounded-lg hover:bg-red-100 cursor-pointer border border-red-100">
              <Trash2 className="w-3.5 h-3.5" />{t.assistant?.clear || 'Clear'}
            </button>
          )}
        </div>
      </div>

      {/* ═══ KB Stats Panel ═══ */}
      {showStats && (
        <div className="mb-3 bg-gradient-to-r from-indigo-50 to-purple-50 rounded-xl border border-indigo-100 p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-indigo-800 flex items-center gap-2">
              <Database className="w-4 h-4" /> {t.assistant?.knowledgeBase || 'Knowledge Base'}
            </h3>
            <button onClick={() => setShowStats(false)} className="text-indigo-300 hover:text-indigo-500 cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-3 gap-3 mb-3">
            <div className="bg-white rounded-xl p-3 text-center border border-indigo-50">
              <p className="text-2xl font-bold text-indigo-700">{kbStats?.knowledgeBase?.count || 0}</p>
              <p className="text-[10px] text-gray-500">{t.assistant?.documents || 'Documents'}</p>
            </div>
            <div className="bg-white rounded-xl p-3 text-center border border-purple-50">
              <p className="text-2xl font-bold text-purple-700">{kbStats?.messageCount || 0}</p>
              <p className="text-[10px] text-gray-500">{t.assistant?.chatMessages || 'Messages'}</p>
            </div>
            <div className="bg-white rounded-xl p-3 text-center border border-green-50">
              <div className={`w-3 h-3 rounded-full mx-auto mb-1 ${kbStats?.knowledgeBase?.available ? 'bg-green-500' : 'bg-red-400'}`} />
              <p className="text-[10px] text-gray-500 font-medium">{kbStats?.knowledgeBase?.available ? 'ChromaDB ✓' : 'ChromaDB ✗'}</p>
            </div>
          </div>
          <button onClick={seedKB}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-xl text-xs font-semibold hover:from-indigo-700 hover:to-purple-700 cursor-pointer shadow-lg shadow-purple-500/20 transition">
            <Zap className="w-3.5 h-3.5" /> {t.assistant?.seedKB || 'Seed Knowledge Base (14 agriculture docs)'}
          </button>
        </div>
      )}

      {/* ═══ OCR Result ═══ */}
      {ocrResult && (
        <div className="mb-3">
          <OCRPreview
            result={ocrResult}
            onUseText={(text) => { setOcrResult(null); sendMessage(text); }}
            onClose={() => setOcrResult(null)}
            t={t}
          />
        </div>
      )}

      {/* ═══ Chat Messages ═══ */}
      <div className="flex-1 overflow-y-auto bg-white rounded-xl border border-gray-100 p-4 space-y-4 mb-3">
        {/* Welcome screen */}
        {messages.length === 0 && !sending && (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <div className="relative mb-6">
              <div className="w-20 h-20 bg-gradient-to-br from-purple-100 to-indigo-100 rounded-3xl flex items-center justify-center shadow-inner">
                <Brain className="w-10 h-10 text-purple-600" />
              </div>
              <div className="absolute -top-1 -right-1 w-6 h-6 bg-green-500 rounded-full flex items-center justify-center border-2 border-white">
                <Mic className="w-3 h-3 text-white" />
              </div>
            </div>
            <h3 className="font-bold text-gray-900 text-lg mb-1">{t.assistant?.welcomeTitle || 'Welcome to AgriSmart AI'}</h3>
            <p className="text-sm text-gray-500 mb-2 max-w-md">{t.assistant?.welcomeDescription || 'Ask about agriculture in French, English, or Tunisian dialect. Use voice or scan documents.'}</p>

            {/* Capability badges */}
            <div className="flex flex-wrap items-center justify-center gap-2 text-[10px] text-gray-400 mb-6">
              <span className="flex items-center gap-1 bg-gray-50 px-2.5 py-1 rounded-full border border-gray-100">
                <Mic className="w-3 h-3 text-red-400" /> {t.assistant?.voiceInput || 'Voice input'}
              </span>
              <span className="flex items-center gap-1 bg-gray-50 px-2.5 py-1 rounded-full border border-gray-100">
                <Brain className="w-3 h-3 text-purple-400" /> {t.assistant?.ragSearch || 'Farm advice'}
              </span>
              <span className="flex items-center gap-1 bg-gray-50 px-2.5 py-1 rounded-full border border-gray-100">
                <Scan className="w-3 h-3 text-amber-400" /> {t.assistant?.ocrScan || 'Document scan'}
              </span>
              <span className="flex items-center gap-1 bg-gray-50 px-2.5 py-1 rounded-full border border-gray-100">
                <Volume2 className="w-3 h-3 text-blue-400" /> {t.assistant?.ttsOutput || 'Text-to-Speech'}
              </span>
              <span className="flex items-center gap-1 bg-gray-50 px-2.5 py-1 rounded-full border border-gray-100">
                <Languages className="w-3 h-3 text-green-400" /> FR · EN · تونسي
              </span>
            </div>

            {/* Suggestions */}
            <div className="flex flex-wrap justify-center gap-2 max-w-lg">
              {SUGGESTIONS.map((s, i) => (
                <button key={i} onClick={() => sendMessage(s)}
                  className="px-4 py-2.5 bg-purple-50 text-purple-700 rounded-xl text-xs font-medium hover:bg-purple-100 cursor-pointer transition-all hover:shadow-sm border border-purple-100">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Message bubbles */}
        {messages.map((m) => (
          <div key={m.id} className={`flex gap-3 ${m.role === 'USER' ? 'justify-end' : 'justify-start'}`}>
            {m.role !== 'USER' && (
              <div className="w-8 h-8 bg-gradient-to-br from-purple-100 to-indigo-100 rounded-lg flex items-center justify-center flex-shrink-0 shadow-sm">
                <Bot className="w-4 h-4 text-purple-600" />
              </div>
            )}
            <div className="max-w-[75%] relative group">
              <div
                dir={isRTL(m.content) ? 'rtl' : 'ltr'}
                className={`px-4 py-3 rounded-2xl text-sm leading-relaxed ${m.role === 'USER'
                ? 'bg-gradient-to-br from-green-600 to-green-700 text-white rounded-br-md shadow-md shadow-green-600/15 whitespace-pre-wrap'
                : 'bg-gray-50 text-gray-800 rounded-bl-md border border-gray-100'} ${isRTL(m.content) ? 'text-right' : ''}`}>
                {m.role === 'ASSISTANT' && animatingMsgId === m.id ? (
                  <TypewriterText
                    text={stripAssistantResultMarkers(m.content)}
                    speed={18}
                    onDone={() => setAnimatingMsgId(null)}
                  />
                ) : m.role === 'ASSISTANT' ? (
                  <FormattedMarkdown text={stripAssistantResultMarkers(m.content)} />
                ) : (
                  m.content
                )}
                <p className={`text-[10px] mt-1.5 ${m.role === 'USER' ? 'text-green-200' : 'text-gray-400'} ${isRTL(m.content) ? 'text-left' : ''}`}>
                  {new Date(m.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                </p>
                {renderUserVideoCard(m)}
                {renderUserImageCard(m)}
                {renderTrackerCard(m)}
                {renderWeatherCard(m)}
                {renderResourceCard(m)}
                {renderMessageHeatmap(m)}
                {renderCowVideoCard(m)}
                {renderPlantDiseaseCard(m)}
                {renderPlantDiseaseFollowupCard(m)}
              </div>
              {/* TTS button on hover */}
              {m.role === 'ASSISTANT' && !m.content.startsWith('❌') && (
                <button
                  onClick={() => playTTS(m.id, stripAssistantResultMarkers(m.content))}
                  className="absolute -bottom-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity bg-white border border-gray-200 rounded-full p-1.5 shadow-sm hover:bg-purple-50 cursor-pointer"
                  title={ttsPlaying === m.id ? 'Stop' : 'Listen'}
                >
                  {ttsPlaying === m.id ? (
                    <VolumeX className="w-3 h-3 text-red-500" />
                  ) : (
                    <Volume2 className="w-3 h-3 text-purple-500" />
                  )}
                </button>
              )}
            </div>
            {m.role === 'USER' && (
              <div className="w-8 h-8 bg-gradient-to-br from-green-100 to-emerald-100 rounded-lg flex items-center justify-center flex-shrink-0 shadow-sm">
                <User className="w-4 h-4 text-green-600" />
              </div>
            )}
          </div>
        ))}

        {/* Typing indicator */}
        {(sending || transcribing) && (
          <div className="flex gap-3">
            <div className="w-8 h-8 bg-gradient-to-br from-purple-100 to-indigo-100 rounded-lg flex items-center justify-center flex-shrink-0">
              <Bot className="w-4 h-4 text-purple-600" />
            </div>
            <div className="px-4 py-3 bg-gray-50 rounded-2xl rounded-bl-md border border-gray-100">
              <div className="flex items-center gap-2">
                <div className="flex gap-1">
                  <div className="w-2 h-2 bg-purple-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <div className="w-2 h-2 bg-purple-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <div className="w-2 h-2 bg-purple-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
                <span className="text-[10px] text-gray-400">
                  {transcribing
                    ? (t.assistant?.transcribing || 'Listening...')
                    : (t.assistant?.thinking || 'Preparing answer...')}
                </span>
              </div>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* ═══ Recording Bar ═══ */}
      {voice.recording && (
        <div className="mb-2 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-3 h-3 bg-red-500 rounded-full animate-pulse" />
              <span className="text-sm font-semibold text-red-700">{t.assistant?.recording || 'Recording...'}</span>
              <span className="text-xs text-red-500 font-mono bg-red-100 px-2 py-0.5 rounded">{formatTime(voice.duration)}</span>
              <AudioVisualizer active />
            </div>
            <div className="flex items-center gap-2">
              <button onClick={voice.cancelRecording}
                className="px-3 py-1.5 text-xs font-medium text-gray-600 bg-white rounded-lg hover:bg-gray-100 cursor-pointer border border-gray-200">
                {t.assistant?.cancel || 'Cancel'}
              </button>
              <button onClick={handleVoiceToggle}
                className="px-3 py-1.5 text-xs font-bold text-white bg-red-600 rounded-lg hover:bg-red-700 cursor-pointer flex items-center gap-1.5 shadow-sm">
                <StopCircle className="w-3 h-3" /> {t.assistant?.sendVoice || 'Send (text)'}
              </button>
              <button onClick={handleVoiceChat}
                className="px-3 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-purple-600 to-indigo-600 rounded-lg hover:from-purple-700 hover:to-indigo-700 cursor-pointer flex items-center gap-1.5 shadow-sm">
                <Volume2 className="w-3 h-3" /> {t.assistant?.sendVoiceFull || 'Send + voice reply'}
              </button>
            </div>
          </div>
          {/* Live speech-to-text preview */}
          {voice.liveTranscript && (
            <div className="flex items-start gap-2 bg-white rounded-lg px-3 py-2 border border-red-100">
              <Languages className="w-3.5 h-3.5 text-red-400 mt-0.5 flex-shrink-0" />
              <p className="text-sm text-gray-700 leading-relaxed" dir="auto">
                {voice.liveTranscript}
                <span className="inline-block w-0.5 h-4 bg-red-500 ml-0.5 animate-pulse align-middle" />
              </p>
            </div>
          )}
          {!voice.liveTranscript && (
            <div className="flex items-center gap-2 bg-white/50 rounded-lg px-3 py-2 border border-red-100/50">
              <Languages className="w-3.5 h-3.5 text-gray-300 flex-shrink-0" />
              <p className="text-xs text-gray-400 italic">{t.assistant?.speakNow || 'Speak now... live preview will appear here'}</p>
            </div>
          )}
        </div>
      )}

      {/* ═══ Input Bar ═══ */}
      <div className="bg-white rounded-xl border border-gray-100 p-3 shadow-sm">
        {selectedVideo && (
          <div className="mb-2 flex items-center justify-between bg-indigo-50 border border-indigo-100 rounded-lg px-2.5 py-2">
            <div className="flex items-center gap-2 min-w-0">
              <Upload className="w-3.5 h-3.5 text-indigo-500 flex-shrink-0" />
              <span className="text-[11px] text-indigo-700 font-medium truncate">{selectedVideo.name}</span>
            </div>
            {selectedVideoPreviewUrl && (
              <div className="w-20 h-12">
                {String(selectedVideo.type || '').startsWith('image/') ? (
                  <img src={selectedVideoPreviewUrl} alt={selectedVideo.name} className="w-full h-full object-cover rounded-md border border-indigo-200" />
                ) : (
                  <LightweightVideoPlayer src={selectedVideoPreviewUrl} className="w-full h-full border-indigo-200" />
                )}
              </div>
            )}
            <button
              onClick={() => {
                if (selectedVideoPreviewUrl) {
                  URL.revokeObjectURL(selectedVideoPreviewUrl);
                }
                setSelectedVideoPreviewUrl('');
                setSelectedVideo(null);
                if (videoInputRef.current) {
                  videoInputRef.current.value = '';
                }
              }}
              className="text-indigo-400 hover:text-indigo-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="flex items-center gap-2">
          {/* OCR button */}
          <input ref={fileInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleOCR} />
          <input
            ref={videoInputRef}
            type="file"
            accept="image/*,video/mp4,video/mov,video/avi,video/mkv,video/webm"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0] || null;
              if (selectedVideoPreviewUrl) {
                URL.revokeObjectURL(selectedVideoPreviewUrl);
                setSelectedVideoPreviewUrl('');
              }
              setSelectedVideo(file);
              if (file) {
                setSelectedVideoPreviewUrl(URL.createObjectURL(file));
              } else if (videoInputRef.current) {
                videoInputRef.current.value = '';
              }
            }}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={ocrProcessing}
            className="w-9 h-9 flex items-center justify-center rounded-xl text-gray-400 hover:text-amber-600 hover:bg-amber-50 transition cursor-pointer disabled:opacity-50"
            title={t.assistant?.scanDocument || 'Scan document (OCR)'}
          >
            {ocrProcessing ? <Loader2 className="w-4 h-4 animate-spin text-amber-500" /> : <Camera className="w-4 h-4" />}
          </button>

          <button
            onClick={() => videoInputRef.current?.click()}
            className="w-9 h-9 flex items-center justify-center rounded-xl text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 transition cursor-pointer"
            title="Upload image or cow video"
          >
            <Upload className="w-4 h-4" />
          </button>

          {/* Text input */}
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t.assistant?.placeholder || 'Type in French, English, or Tunisian dialect (تونسي)...'}
            className="flex-1 text-sm outline-none bg-transparent"
            disabled={voice.recording || transcribing}
          />

          {/* Voice button */}
          <button
            onClick={handleVoiceToggle}
            disabled={sending || transcribing}
            className={`w-9 h-9 flex items-center justify-center rounded-xl transition cursor-pointer disabled:opacity-40
              ${voice.recording
                ? 'bg-red-500 text-white animate-pulse shadow-lg shadow-red-500/30'
                : 'text-gray-400 hover:text-purple-600 hover:bg-purple-50'}`}
            title={voice.recording ? (t.assistant?.stopRecording || 'Stop recording') : (t.assistant?.startRecording || 'Start voice recording')}
          >
            {transcribing ? <Loader2 className="w-4 h-4 animate-spin" /> : voice.recording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          {/* Send button */}
          <button
            onClick={() => sendMessage()}
            disabled={!input.trim() || sending || voice.recording}
            className="w-9 h-9 bg-gradient-to-br from-purple-600 to-indigo-600 text-white rounded-xl flex items-center justify-center hover:from-purple-700 hover:to-indigo-700 disabled:opacity-40 cursor-pointer shadow-lg shadow-purple-500/20 transition"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>

        {/* Footer badges */}
        <div className="flex items-center gap-3 mt-2 px-1">
          <span className="text-[9px] text-gray-300 flex items-center gap-1"><Mic className="w-2.5 h-2.5" /> Voice</span>
          <span className="text-[9px] text-gray-300 flex items-center gap-1"><Brain className="w-2.5 h-2.5" /> Farm memory</span>
          <span className="text-[9px] text-gray-300 flex items-center gap-1"><Camera className="w-2.5 h-2.5" /> Document scan</span>
          <span className="text-[9px] text-gray-300 flex items-center gap-1"><Volume2 className="w-2.5 h-2.5" /> Spoken reply</span>
        </div>
      </div>
    </div>
  );
}
