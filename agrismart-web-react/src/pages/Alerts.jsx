import { useEffect, useState } from 'react';
import { Bell, CheckCircle, AlertTriangle, Info, XCircle, CheckCheck } from 'lucide-react';
import api from '../api/axios';
import useFarmStore from '../stores/farmStore';
import useLangStore from '../stores/langStore';
import useSimulationStore from '../stores/simulationStore';

const TYPE_STYLES = {
  DISEASE: { icon: XCircle, color: 'text-red-500', bg: 'bg-red-50' },
  WEATHER: { icon: AlertTriangle, color: 'text-amber-500', bg: 'bg-amber-50' },
  IRRIGATION: { icon: Info, color: 'text-blue-500', bg: 'bg-blue-50' },
  SYSTEM: { icon: Bell, color: 'text-gray-500', bg: 'bg-gray-50' },
  RESOURCE: { icon: Info, color: 'text-purple-500', bg: 'bg-purple-50' },
};

const SEVERITY_STYLES = {
  INFO: 'border-l-blue-400',
  WARNING: 'border-l-amber-400',
  ERROR: 'border-l-red-400',
  CRITICAL: 'border-l-red-600',
};

export default function Alerts() {
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all'); // all, unread, read
  const { selectedFarm } = useFarmStore();
  const { t, lang } = useLangStore();

  const TYPE_CONFIG = {
    DISEASE: { ...TYPE_STYLES.DISEASE, label: t.alerts.disease },
    WEATHER: { ...TYPE_STYLES.WEATHER, label: t.alerts.weather },
    IRRIGATION: { ...TYPE_STYLES.IRRIGATION, label: t.alerts.irrigationType },
    SYSTEM: { ...TYPE_STYLES.SYSTEM, label: t.alerts.system },
    RESOURCE: { ...TYPE_STYLES.RESOURCE, label: t.alerts.resource },
  };

  const { tick } = useSimulationStore();

  useEffect(() => {
    loadAlerts();
  }, [selectedFarm]);

  useEffect(() => {
    if (tick > 0) loadAlerts(true);
  }, [tick]);

  const loadAlerts = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const params = selectedFarm ? { farmId: selectedFarm.id } : {};
      const res = await api.get('/alerts', { params });
      setAlerts(res.data);
    } catch (err) {
      console.error(err);
    }
    if (!silent) setLoading(false);
  };

  const markRead = async (id) => {
    try {
      await api.put(`/alerts/${id}/read`);
      setAlerts((prev) => prev.map((a) => a.id === id ? { ...a, isRead: true } : a));
    } catch (err) {
      console.error(err);
    }
  };

  const markAllRead = async () => {
    try {
      await api.put('/alerts/read-all');
      setAlerts((prev) => prev.map((a) => ({ ...a, isRead: true })));
    } catch (err) {
      console.error(err);
    }
  };

  const unreadCount = alerts.filter((a) => !a.isRead).length;
  const filtered = filter === 'all' ? alerts : filter === 'unread' ? alerts.filter((a) => !a.isRead) : alerts.filter((a) => a.isRead);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t.alerts.title}</h1>
          <p className="text-sm text-gray-500 mt-1">{t.alerts.subtitle}</p>
        </div>
        {unreadCount > 0 && (
          <button
            onClick={markAllRead}
            className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 cursor-pointer"
          >
            <CheckCheck className="w-4 h-4" />
            {t.alerts.markAllRead} ({unreadCount})
          </button>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-gray-100 p-4 text-center">
          <p className="text-2xl font-bold text-gray-900">{alerts.length}</p>
          <p className="text-xs text-gray-500">{t.alerts.total}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 p-4 text-center">
          <p className="text-2xl font-bold text-amber-600">{unreadCount}</p>
          <p className="text-xs text-gray-500">{t.alerts.unread}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 p-4 text-center">
          <p className="text-2xl font-bold text-red-600">{alerts.filter((a) => a.severity === 'ERROR' || a.severity === 'CRITICAL').length}</p>
          <p className="text-xs text-gray-500">{t.alerts.critical}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 p-4 text-center">
          <p className="text-2xl font-bold text-green-600">{alerts.filter((a) => a.isRead).length}</p>
          <p className="text-xs text-gray-500">{t.alerts.read}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-2">
        {[
          { key: 'all', label: t.alerts.allFilter },
          { key: 'unread', label: t.alerts.unreadFilter },
          { key: 'read', label: t.alerts.readFilter },
        ].map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`px-4 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${filter === f.key ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
          >{f.label}</button>
        ))}
      </div>

      {/* Alert List */}
      <div className="space-y-3">
        {filtered.length === 0 && (
          <div className="bg-white rounded-xl border border-gray-100 p-10 text-center text-sm text-gray-400">
            {t.alerts.noAlerts}
          </div>
        )}
        {filtered.map((a) => {
          const cfg = TYPE_CONFIG[a.type] || TYPE_CONFIG.SYSTEM;
          const Icon = cfg.icon;
          const sevBorder = SEVERITY_STYLES[a.severity] || SEVERITY_STYLES.INFO;
          return (
            <div
              key={a.id}
              className={`bg-white rounded-xl border border-gray-100 border-l-4 ${sevBorder} p-5 flex items-start gap-4 ${!a.isRead ? 'ring-1 ring-blue-100' : 'opacity-75'}`}
            >
              <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${cfg.bg}`}>
                <Icon className={`w-5 h-5 ${cfg.color}`} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <h4 className="font-semibold text-gray-900 text-sm">{a.title}</h4>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.color}`}>{cfg.label}</span>
                  {!a.isRead && (
                    <span className="w-2 h-2 bg-blue-500 rounded-full" />
                  )}
                </div>
                <p className="text-sm text-gray-600">{a.message}</p>
                <p className="text-xs text-gray-400 mt-2">
                  {new Date(a.createdAt).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
              {!a.isRead && (
                <button
                  onClick={() => markRead(a.id)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-green-50 text-green-600 rounded-lg text-xs font-medium hover:bg-green-100 cursor-pointer flex-shrink-0"
                >
                  <CheckCircle className="w-3.5 h-3.5" />
                  {t.alerts.readBtn}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
