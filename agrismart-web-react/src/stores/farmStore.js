import { create } from 'zustand';
import api from '../api/axios';

const useFarmStore = create((set) => ({
  farms: [],
  selectedFarm: null,
  loading: false,

  fetchFarms: async () => {
    set({ loading: true });
    try {
      const { data } = await api.get('/farms');
      set({ farms: data, selectedFarm: data[0] || null, loading: false });
    } catch {
      set({ loading: false });
    }
  },

  selectFarm: (farm) => set({ selectedFarm: farm }),

  createFarm: async (farmData) => {
    const { data } = await api.post('/farms', farmData);
    set((state) => ({ farms: [...state.farms, data] }));
    return data;
  },
}));

export default useFarmStore;
