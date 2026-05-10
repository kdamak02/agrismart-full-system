import { create } from 'zustand';
import en from '../i18n/en';
import fr from '../i18n/fr';

const translations = { en, fr };

const useLangStore = create((set, get) => ({
  lang: localStorage.getItem('agrismart-lang') || 'fr',
  t: translations[localStorage.getItem('agrismart-lang') || 'fr'],

  setLang: (lang) => {
    localStorage.setItem('agrismart-lang', lang);
    set({ lang, t: translations[lang] });
  },
}));

export default useLangStore;
