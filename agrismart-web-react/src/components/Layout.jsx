import { useEffect, useState } from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Droplets, Sprout, CloudSun, Radar, Package, Bug, MessageCircle,
  Bell, LogOut, Menu, X, ChevronDown, Leaf, Globe, Cpu, Activity
} from 'lucide-react';
import useAuthStore from '../stores/authStore';
import useFarmStore from '../stores/farmStore';
import useLangStore from '../stores/langStore';
import useSimulationStore from '../stores/simulationStore';

const navKeys = [
  { to: '/', icon: LayoutDashboard, key: 'dashboard' },
  { to: '/irrigation', icon: Droplets, key: 'irrigation' },
  { to: '/crops', icon: Sprout, key: 'cropPlanning' },
  { to: '/climate', icon: CloudSun, key: 'climate' },
  { to: '/drones', icon: Radar, key: 'drones' },
  { to: '/resources', icon: Package, key: 'resources' },
  { to: '/diseases', icon: Bug, key: 'diseases' },
  { to: '/assistant', icon: MessageCircle, key: 'assistant' },
  { to: '/alerts', icon: Bell, key: 'alerts' },
  { to: '/hardware', icon: Cpu, key: 'hardware' },
];

export default function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, logout } = useAuthStore();
  const { farms, selectedFarm, fetchFarms, selectFarm } = useFarmStore();
  const { lang, t, setLang } = useLangStore();
  const running = useSimulationStore((state) => state.running);
  const simLoading = useSimulationStore((state) => state.loading);
  const startSim = useSimulationStore((state) => state.start);
  const stopSim = useSimulationStore((state) => state.stop);
  const checkStatus = useSimulationStore((state) => state.checkStatus);
  const [farmDropdown, setFarmDropdown] = useState(false);
  const [langDropdown, setLangDropdown] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    fetchFarms();
    checkStatus();
  }, [fetchFarms, checkStatus]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="flex h-screen bg-gray-50">
      {/* Sidebar */}
      <aside
        className={`
          fixed inset-y-0 left-0 z-50 bg-white border-r border-gray-200 
          transform transition-all duration-300 ease-in-out
          ${sidebarOpen ? 'w-64' : 'w-20'}
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}
          lg:translate-x-0 lg:static
        `}
      >
        {/* Logo */}
        <div className="flex items-center h-16 px-4 border-b border-gray-200">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 bg-gradient-to-br from-primary-500 to-primary-700 rounded-xl flex items-center justify-center shadow-lg shadow-primary-500/30">
              <Leaf className="w-6 h-6 text-white" />
            </div>
            {sidebarOpen && (
              <div>
                <h1 className="text-lg font-bold text-gray-900">AgriSmart</h1>
                <p className="text-[10px] text-gray-400 -mt-1">{t.common.tagline}</p>
              </div>
            )}
          </div>
        </div>

        {/* Farm Selector */}
        {sidebarOpen && selectedFarm && (
          <div className="px-4 py-3 border-b border-gray-100">
            <div
              className="relative cursor-pointer"
              onClick={() => setFarmDropdown(!farmDropdown)}
            >
              <div className="flex items-center justify-between p-2 rounded-lg bg-primary-50 hover:bg-primary-100">
                <div>
                  <p className="text-xs font-medium text-primary-700">{selectedFarm.name}</p>
                  <p className="text-[10px] text-primary-500">{selectedFarm.area} ha</p>
                </div>
                <ChevronDown className="w-4 h-4 text-primary-600" />
              </div>
              {farmDropdown && (
                <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-50">
                  {farms.map((farm) => (
                    <button
                      key={farm.id}
                      className="w-full text-left px-3 py-2 text-sm hover:bg-primary-50 first:rounded-t-lg last:rounded-b-lg"
                      onClick={() => { selectFarm(farm); setFarmDropdown(false); }}
                    >
                      {farm.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Nav Links */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navKeys.map(({ to, icon: Icon, key }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200
                ${isActive
                  ? 'bg-primary-500 text-white shadow-md shadow-primary-500/30'
                  : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                }
                ${!sidebarOpen ? 'justify-center' : ''}
                `
              }
            >
              <Icon className="w-5 h-5 flex-shrink-0" />
              {sidebarOpen && <span>{t.nav[key]}</span>}
            </NavLink>
          ))}
        </nav>

        {/* User */}
        <div className="border-t border-gray-200 p-4">
          <div className={`flex items-center ${sidebarOpen ? 'gap-3' : 'justify-center'}`}>
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-primary-400 to-primary-600 flex items-center justify-center text-white text-sm font-bold">
              {user?.firstName?.[0]}{user?.lastName?.[0]}
            </div>
            {sidebarOpen && (
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900 truncate">{user?.firstName} {user?.lastName}</p>
                <p className="text-xs text-gray-500 truncate">{user?.email}</p>
              </div>
            )}
            {sidebarOpen && (
              <button onClick={handleLogout} className="text-gray-400 hover:text-danger-500 cursor-pointer">
                <LogOut className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 bg-black/40 z-40 lg:hidden" onClick={() => setMobileOpen(false)} />
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Header */}
        <header className="h-16 bg-white border-b border-gray-200 flex items-center justify-between px-4 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              className="lg:hidden text-gray-500 hover:text-gray-700 cursor-pointer"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="w-6 h-6" />
            </button>
            <button
              className="hidden lg:block text-gray-400 hover:text-gray-600 cursor-pointer"
              onClick={() => setSidebarOpen(!sidebarOpen)}
            >
              {sidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
          <div className="flex items-center gap-4">
            {/* Simulation Mode Toggle */}
            <button
              onClick={() => running ? stopSim() : startSim()}
              disabled={simLoading}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer disabled:opacity-50 ${
                running
                  ? 'bg-green-50 text-green-700 ring-2 ring-green-400 shadow-lg shadow-green-500/20'
                  : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
              }`}
            >
              <Activity className={`w-4 h-4 ${running ? 'animate-pulse text-green-600' : ''}`} />
              {running ? (t.simulation?.live || '● SIM LIVE') : (t.simulation?.off || '○ SIM OFF')}
              {running && <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />}
            </button>

            {/* Language Selector */}
            <div className="relative">
              <button
                onClick={() => setLangDropdown(!langDropdown)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm text-gray-500 hover:bg-gray-100 hover:text-gray-700 cursor-pointer"
              >
                <Globe className="w-4 h-4" />
                <span className="text-xs font-medium uppercase">{lang}</span>
                <ChevronDown className="w-3 h-3" />
              </button>
              {langDropdown && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setLangDropdown(false)} />
                  <div className="absolute right-0 mt-1 w-36 bg-white border border-gray-200 rounded-lg shadow-lg z-50 py-1">
                    {[{ code: 'en', flag: '🇬🇧' }, { code: 'fr', flag: '🇫🇷' }].map((l) => (
                      <button
                        key={l.code}
                        onClick={() => { setLang(l.code); setLangDropdown(false); }}
                        className={`w-full text-left px-3 py-2 text-sm flex items-center gap-2 hover:bg-gray-50 cursor-pointer ${lang === l.code ? 'bg-primary-50 text-primary-700 font-medium' : 'text-gray-700'}`}
                      >
                        <span>{l.flag}</span>
                        {t.lang[l.code]}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            <NavLink to="/alerts" className="relative text-gray-400 hover:text-gray-600">
              <Bell className="w-5 h-5" />
              <span className="absolute -top-1 -right-1 w-4 h-4 bg-danger-500 text-white text-[10px] flex items-center justify-center rounded-full">3</span>
            </NavLink>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
