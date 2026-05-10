import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Leaf, Globe } from 'lucide-react';
import useAuthStore from '../stores/authStore';
import useLangStore from '../stores/langStore';

export default function Register() {
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', password: '', phone: '', role: 'FARMER' });
  const { register, loading, error, clearError } = useAuthStore();
  const { lang, t, setLang } = useLangStore();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    const ok = await register(form);
    if (ok) navigate('/');
  };

  const update = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 via-white to-accent-50 flex items-center justify-center p-4">
      {/* Language toggle */}
      <div className="fixed top-4 right-4 z-50">
        <button
          onClick={() => setLang(lang === 'fr' ? 'en' : 'fr')}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-white/80 backdrop-blur rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-white cursor-pointer shadow-sm"
        >
          <Globe className="w-4 h-4" />
          {lang === 'fr' ? '🇬🇧 EN' : '🇫🇷 FR'}
        </button>
      </div>
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-gradient-to-br from-primary-500 to-primary-700 rounded-2xl shadow-xl shadow-primary-500/30 mb-4">
            <Leaf className="w-9 h-9 text-white" />
          </div>
          <h1 className="text-3xl font-bold text-gray-900">AgriSmart</h1>
        </div>

        <div className="bg-white rounded-2xl shadow-xl shadow-gray-200/60 p-8">
          <h2 className="text-xl font-semibold text-gray-900 mb-6">{t.auth.registerTitle}</h2>

          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              {error}
              <button onClick={clearError} className="ml-2 font-medium underline cursor-pointer">×</button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t.auth.firstName}</label>
                <input type="text" value={form.firstName} onChange={(e) => update('firstName', e.target.value)}
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-primary-500 outline-none text-sm" required />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t.auth.lastName}</label>
                <input type="text" value={form.lastName} onChange={(e) => update('lastName', e.target.value)}
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-primary-500 outline-none text-sm" required />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t.auth.email}</label>
              <input type="email" value={form.email} onChange={(e) => update('email', e.target.value)}
                className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-primary-500 outline-none text-sm" required />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t.auth.password}</label>
              <input type="password" value={form.password} onChange={(e) => update('password', e.target.value)}
                className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-primary-500 outline-none text-sm" required />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t.auth.phone}</label>
              <input type="tel" value={form.phone} onChange={(e) => update('phone', e.target.value)}
                className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-primary-500 outline-none text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t.auth.role}</label>
              <select value={form.role} onChange={(e) => update('role', e.target.value)}
                className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-primary-500 outline-none text-sm">
                <option value="FARMER">{t.auth.roleFarmer}</option>
                <option value="AGRONOMIST">{t.auth.roleAgronomist}</option>
              </select>
            </div>
            <button type="submit" disabled={loading}
              className="w-full py-2.5 bg-gradient-to-r from-primary-500 to-primary-600 text-white rounded-xl font-medium shadow-lg shadow-primary-500/30 disabled:opacity-50 cursor-pointer">
              {loading ? t.auth.creating : t.auth.createAccount}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-gray-500">
            {t.auth.alreadyAccount}{' '}
            <Link to="/login" className="text-primary-600 font-medium hover:underline">{t.auth.signIn}</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
