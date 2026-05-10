import { create } from 'zustand';
import api from '../api/axios';

const useDashboardStore = create((set) => ({
  stats: null,
  activity: null,
  loading: false,

  fetchStats: async (silent = false, farmId = null) => {
    if (!silent) set({ loading: true });
    try {
      const model = (() => {
        try {
          return localStorage.getItem('weather.useModel') === 'true'
            ? localStorage.getItem('weather.selectedModel')
            : null;
        } catch (e) {
          return null;
        }
      })();
      const query = {};
      if (model) query.model = model;
      if (farmId) query.farmId = farmId;
      const params = Object.keys(query).length ? { params: query } : {};
      const [statsRes, activityRes] = await Promise.all([
        api.get('/dashboard/stats', params),
        api.get('/dashboard/activity'),
      ]);
      set({ stats: statsRes.data, activity: activityRes.data, loading: false });
    } catch {
      if (!silent) set({ loading: false });
    }
  },
}));

export default useDashboardStore;
