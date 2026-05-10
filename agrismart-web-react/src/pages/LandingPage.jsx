import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Leaf, Droplets, Sprout, CloudSun, Radar, Package, Bug, MessageCircle,
  Cpu, BarChart3, Shield, Zap, Globe, ChevronRight, Play, ArrowRight,
  Check, Star, Users, MapPin, TrendingUp, Eye, Menu, X
} from 'lucide-react';
import useLangStore from '../stores/langStore';

/* ───── Animated counter ───── */
function Counter({ end, duration = 2000, suffix = '' }) {
  const [count, setCount] = useState(0);
  const ref = useRef(null);
  const started = useRef(false);

  useEffect(() => {
    const obs = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !started.current) {
        started.current = true;
        const start = performance.now();
        const step = (now) => {
          const p = Math.min((now - start) / duration, 1);
          setCount(Math.floor(p * end));
          if (p < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }
    }, { threshold: 0.3 });
    if (ref.current) obs.observe(ref.current);
    return () => obs.disconnect();
  }, [end, duration]);

  return <span ref={ref}>{count.toLocaleString()}{suffix}</span>;
}

/* ───── Feature card ───── */
function FeatureCard({ icon: Icon, title, desc, color, delay }) {
  return (
    <div
      className="group relative bg-white rounded-2xl p-6 shadow-lg shadow-gray-200/50 hover:shadow-xl hover:shadow-primary-100/50 border border-gray-100 hover:border-primary-200 transition-all duration-500 hover:-translate-y-1"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className={`inline-flex items-center justify-center w-12 h-12 rounded-xl ${color} mb-4 group-hover:scale-110 transition-transform duration-300`}>
        <Icon className="w-6 h-6 text-white" />
      </div>
      <h3 className="text-lg font-semibold text-gray-900 mb-2">{title}</h3>
      <p className="text-gray-500 text-sm leading-relaxed">{desc}</p>
    </div>
  );
}

export default function LandingPage() {
  const { lang, t, setLang } = useLangStore();
  const lt = t.landing;
  const [menuOpen, setMenuOpen] = useState(false);
  const navLinks = [
    { label: lt.navFeatures, href: '#features' },
    { label: lt.navHow, href: '#how' },
    { label: lt.navStats, href: '#stats' },
    { label: lt.navTech, href: '#tech' },
  ];

  return (
    <div className="min-h-screen bg-white overflow-x-hidden">

      {/* ════════ NAV ════════ */}
      <nav className="fixed top-0 inset-x-0 z-50 bg-white/80 backdrop-blur-xl border-b border-gray-100">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="w-9 h-9 shrink-0 bg-gradient-to-br from-primary-500 to-primary-700 rounded-xl flex items-center justify-center shadow-lg shadow-primary-500/30">
              <Leaf className="w-5 h-5 text-white" />
            </div>
            <span className="text-lg sm:text-xl font-bold text-gray-900 truncate">AgriSmart</span>
          </div>
          <div className="hidden md:flex items-center gap-8 text-sm font-medium text-gray-600">
            <a href="#features" className="hover:text-primary-600 transition-colors">{lt.navFeatures}</a>
            <a href="#how" className="hover:text-primary-600 transition-colors">{lt.navHow}</a>
            <a href="#stats" className="hover:text-primary-600 transition-colors">{lt.navStats}</a>
            <a href="#tech" className="hover:text-primary-600 transition-colors">{lt.navTech}</a>
            <Link to="/pricing" className="hover:text-primary-600 transition-colors">{lt.navPricing}</Link>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <button
              onClick={() => setLang(lang === 'fr' ? 'en' : 'fr')}
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap px-2.5 sm:px-3 rounded-lg border border-gray-200 text-xs sm:text-sm text-gray-600 hover:bg-gray-50 cursor-pointer transition-colors"
            >
              <Globe className="w-4 h-4 shrink-0" />
              {lang === 'fr' ? 'EN' : 'FR'}
            </button>
            <Link to="/login" className="px-2 sm:px-4 py-2 text-sm font-medium text-gray-700 hover:text-primary-600 transition-colors whitespace-nowrap">
              {lt.signIn}
            </Link>
            <Link to="/register" className="hidden sm:inline-flex px-5 py-2 bg-gradient-to-r from-primary-500 to-primary-600 text-white text-sm font-medium rounded-xl shadow-lg shadow-primary-500/30 hover:shadow-primary-500/50 transition-all whitespace-nowrap">
              {lt.getStarted}
            </Link>
            <button
              type="button"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
              className="inline-flex md:hidden h-9 w-9 items-center justify-center rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 transition-colors"
            >
              {menuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <div className="md:hidden border-t border-gray-100 bg-white shadow-lg shadow-gray-200/50">
            <div className="px-4 py-3 flex flex-col gap-1 text-sm font-medium text-gray-700">
              {navLinks.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="rounded-lg px-3 py-2 hover:bg-primary-50 hover:text-primary-700 transition-colors"
                >
                  {item.label}
                </a>
              ))}
              <Link
                to="/pricing"
                onClick={() => setMenuOpen(false)}
                className="rounded-lg px-3 py-2 hover:bg-primary-50 hover:text-primary-700 transition-colors"
              >
                {lt.navPricing}
              </Link>
              <Link
                to="/register"
                onClick={() => setMenuOpen(false)}
                className="mt-2 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-primary-500 to-primary-600 px-4 py-2.5 font-semibold text-white shadow-lg shadow-primary-500/25"
              >
                {lt.getStarted}
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        )}
      </nav>

      {/* ════════ HERO ════════ */}
      <section className="relative pt-32 pb-20 lg:pt-40 lg:pb-32">
        {/* Background decoration */}
        <div className="absolute inset-0 -z-10">
          <div className="absolute top-20 left-10 w-72 h-72 bg-primary-200/30 rounded-full blur-3xl animate-pulse" />
          <div className="absolute top-40 right-10 w-96 h-96 bg-accent-200/20 rounded-full blur-3xl animate-pulse" style={{ animationDelay: '1s' }} />
          <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-full h-px bg-gradient-to-r from-transparent via-gray-200 to-transparent" />
        </div>

        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-4xl mx-auto text-center">
            {/* Badge */}
            <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-primary-50 border border-primary-200 rounded-full text-sm text-primary-700 font-medium mb-8 landing-fade-up">
              <Zap className="w-4 h-4" />
              {lt.heroBadge}
            </div>

            <h1 className="text-5xl lg:text-7xl font-extrabold text-gray-900 leading-tight mb-6 landing-fade-up" style={{ animationDelay: '100ms' }}>
              {lt.heroTitle1}{' '}
              <span className="bg-gradient-to-r from-primary-500 to-accent-500 bg-clip-text text-transparent">
                {lt.heroTitle2}
              </span>
            </h1>

            <p className="text-lg lg:text-xl text-gray-500 max-w-2xl mx-auto mb-10 leading-relaxed landing-fade-up" style={{ animationDelay: '200ms' }}>
              {lt.heroSub}
            </p>

            <div className="flex flex-wrap items-center justify-center gap-4 landing-fade-up" style={{ animationDelay: '300ms' }}>
              <Link
                to="/register"
                className="inline-flex items-center gap-2 px-8 py-3.5 bg-gradient-to-r from-primary-500 to-primary-600 text-white font-semibold rounded-2xl shadow-xl shadow-primary-500/30 hover:shadow-primary-500/50 hover:scale-105 transition-all duration-300 text-base"
              >
                {lt.heroCta}
                <ArrowRight className="w-5 h-5" />
              </Link>
              <a
                href="#features"
                className="inline-flex items-center gap-2 px-8 py-3.5 bg-white text-gray-700 font-semibold rounded-2xl border border-gray-200 shadow-lg shadow-gray-100/50 hover:border-primary-300 hover:text-primary-600 transition-all duration-300 text-base"
              >
                <Play className="w-5 h-5" />
                {lt.heroExplore}
              </a>
            </div>
          </div>

          {/* Hero graphic — abstract dashboard preview */}
          <div className="mt-16 max-w-5xl mx-auto landing-fade-up" style={{ animationDelay: '500ms' }}>
            <div className="relative rounded-3xl border border-gray-200 bg-gradient-to-br from-gray-50 to-white shadow-2xl shadow-gray-200/60 overflow-hidden">
              {/* Mock top bar */}
              <div className="flex items-center gap-2 px-3 sm:px-5 py-3 border-b border-gray-100 bg-white/80">
                <div className="w-3 h-3 rounded-full bg-red-400" />
                <div className="w-3 h-3 rounded-full bg-yellow-400" />
                <div className="w-3 h-3 rounded-full bg-green-400" />
                <div className="ml-4 flex-1 h-5 bg-gray-100 rounded-full max-w-xs" />
              </div>
              {/* Mock dashboard grid */}
              <div className="p-3 sm:p-6 grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
                {/* Stat cards */}
                {[
                  { icon: Sprout, label: lt.previewCrops, val: '24', color: 'from-primary-500 to-primary-600' },
                  { icon: Droplets, label: lt.previewIrrigation, val: '87%', color: 'from-blue-500 to-blue-600' },
                  { icon: CloudSun, label: lt.previewWeather, val: '28°C', color: 'from-amber-500 to-orange-500' },
                  { icon: Bug, label: lt.previewHealth, val: '96%', color: 'from-emerald-500 to-emerald-600' },
                ].map((c, i) => (
                  <div key={i} className="bg-white rounded-xl p-3 sm:p-4 border border-gray-100 shadow-sm min-h-32 sm:min-h-0">
                    <div className={`w-8 h-8 rounded-lg bg-gradient-to-br ${c.color} flex items-center justify-center mb-2`}>
                      <c.icon className="w-4 h-4 text-white" />
                    </div>
                    <div className="text-xl sm:text-2xl font-bold text-gray-900">{c.val}</div>
                    <div className="text-[11px] sm:text-xs leading-tight text-gray-400 mt-1 break-words">{c.label}</div>
                  </div>
                ))}
                {/* Fake chart area */}
                <div className="col-span-2 sm:col-span-3 bg-white rounded-xl p-3 sm:p-4 border border-gray-100 shadow-sm h-36 sm:h-44 flex items-end gap-1.5">
                  {[40, 65, 45, 80, 55, 70, 90, 60, 75, 85, 50, 95].map((h, i) => (
                    <div key={i} className="flex-1 bg-gradient-to-t from-primary-500 to-primary-300 rounded-t-md transition-all duration-500 landing-bar-grow" style={{ height: `${h}%`, animationDelay: `${800 + i * 80}ms` }} />
                  ))}
                </div>
                {/* Fake map area */}
                <div className="col-span-2 sm:col-span-1 bg-gradient-to-br from-primary-50 to-accent-50 rounded-xl p-4 border border-gray-100 shadow-sm h-32 sm:h-44 flex items-center justify-center">
                  <MapPin className="w-10 h-10 text-primary-400 animate-bounce" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ════════ FEATURES ════════ */}
      <section id="features" className="py-24 bg-gradient-to-b from-gray-50/50 to-white">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-primary-50 border border-primary-200 rounded-full text-sm text-primary-700 font-medium mb-4">
              <BarChart3 className="w-4 h-4" />
              {lt.featuresBadge}
            </div>
            <h2 className="text-3xl lg:text-4xl font-bold text-gray-900 mb-4">{lt.featuresTitle}</h2>
            <p className="text-gray-500 max-w-2xl mx-auto">{lt.featuresSub}</p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              { icon: LayoutDashboardIcon, title: lt.fDashboard, desc: lt.fDashboardDesc, color: 'bg-gradient-to-br from-primary-500 to-primary-600' },
              { icon: Droplets, title: lt.fIrrigation, desc: lt.fIrrigationDesc, color: 'bg-gradient-to-br from-blue-500 to-blue-600' },
              { icon: Sprout, title: lt.fCrops, desc: lt.fCropsDesc, color: 'bg-gradient-to-br from-emerald-500 to-emerald-600' },
              { icon: CloudSun, title: lt.fClimate, desc: lt.fClimateDesc, color: 'bg-gradient-to-br from-amber-500 to-orange-500' },
              { icon: Radar, title: lt.fDrones, desc: lt.fDronesDesc, color: 'bg-gradient-to-br from-purple-500 to-purple-600' },
              { icon: Package, title: lt.fResources, desc: lt.fResourcesDesc, color: 'bg-gradient-to-br from-cyan-500 to-cyan-600' },
              { icon: Bug, title: lt.fDiseases, desc: lt.fDiseasesDesc, color: 'bg-gradient-to-br from-red-500 to-red-600' },
              { icon: MessageCircle, title: lt.fAssistant, desc: lt.fAssistantDesc, color: 'bg-gradient-to-br from-indigo-500 to-indigo-600' },
              { icon: Cpu, title: lt.fHardware, desc: lt.fHardwareDesc, color: 'bg-gradient-to-br from-gray-600 to-gray-700' },
            ].map((f, i) => (
              <FeatureCard key={i} icon={f.icon} title={f.title} desc={f.desc} color={f.color} delay={i * 80} />
            ))}
          </div>
        </div>
      </section>

      {/* ════════ HOW IT WORKS ════════ */}
      <section id="how" className="py-24">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16">
            <h2 className="text-3xl lg:text-4xl font-bold text-gray-900 mb-4">{lt.howTitle}</h2>
            <p className="text-gray-500 max-w-2xl mx-auto">{lt.howSub}</p>
          </div>

          <div className="grid md:grid-cols-3 gap-8 relative">
            {/* Connecting line */}
            <div className="hidden md:block absolute top-16 left-[16.66%] right-[16.66%] h-0.5 bg-gradient-to-r from-primary-200 via-primary-400 to-primary-200" />

            {[
              { step: '01', icon: Cpu, title: lt.howStep1, desc: lt.howStep1Desc },
              { step: '02', icon: BarChart3, title: lt.howStep2, desc: lt.howStep2Desc },
              { step: '03', icon: TrendingUp, title: lt.howStep3, desc: lt.howStep3Desc },
            ].map((s, i) => (
              <div key={i} className="text-center relative">
                <div className="inline-flex items-center justify-center w-32 h-32 rounded-full bg-gradient-to-br from-primary-50 to-primary-100 border-4 border-white shadow-xl mb-6 relative z-10">
                  <s.icon className="w-12 h-12 text-primary-600" />
                  <div className="absolute -top-2 -right-2 w-8 h-8 bg-primary-500 text-white text-xs font-bold rounded-full flex items-center justify-center shadow-lg">
                    {s.step}
                  </div>
                </div>
                <h3 className="text-xl font-semibold text-gray-900 mb-2">{s.title}</h3>
                <p className="text-gray-500 text-sm leading-relaxed max-w-xs mx-auto">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ════════ STATS ════════ */}
      <section id="stats" className="py-24 bg-gradient-to-br from-primary-600 via-primary-700 to-primary-800 relative overflow-hidden">
        {/* Background deco */}
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-10 left-10 w-40 h-40 border border-white rounded-full" />
          <div className="absolute bottom-10 right-20 w-64 h-64 border border-white rounded-full" />
          <div className="absolute top-1/2 left-1/3 w-24 h-24 border border-white rounded-full" />
        </div>

        <div className="max-w-7xl mx-auto px-6 relative z-10">
          <div className="text-center mb-16">
            <h2 className="text-3xl lg:text-4xl font-bold text-white mb-4">{lt.statsTitle}</h2>
            <p className="text-primary-200 max-w-2xl mx-auto">{lt.statsSub}</p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {[
              { val: 30, suffix: '%', label: lt.statWater },
              { val: 95, suffix: '%', label: lt.statDetection },
              { val: 10, suffix: '+', label: lt.statModules },
              { val: 24, suffix: '/7', label: lt.statMonitoring },
            ].map((s, i) => (
              <div key={i} className="text-center">
                <div className="text-5xl lg:text-6xl font-extrabold text-white mb-2">
                  <Counter end={s.val} suffix={s.suffix} />
                </div>
                <div className="text-primary-200 font-medium">{s.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ════════ TECH STACK ════════ */}
      <section id="tech" className="py-24">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16">
            <h2 className="text-3xl lg:text-4xl font-bold text-gray-900 mb-4">{lt.techTitle}</h2>
            <p className="text-gray-500 max-w-2xl mx-auto">{lt.techSub}</p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              { name: 'React 19', desc: lt.techReact, color: 'bg-cyan-50 text-cyan-600 border-cyan-200' },
              { name: 'Express.js', desc: lt.techExpress, color: 'bg-gray-50 text-gray-600 border-gray-200' },
              { name: 'PostgreSQL', desc: lt.techPostgres, color: 'bg-blue-50 text-blue-600 border-blue-200' },
              { name: 'Prisma ORM', desc: lt.techPrisma, color: 'bg-indigo-50 text-indigo-600 border-indigo-200' },
              { name: 'Tailwind CSS', desc: lt.techTailwind, color: 'bg-teal-50 text-teal-600 border-teal-200' },
              { name: 'Groq AI', desc: lt.techGroq, color: 'bg-orange-50 text-orange-600 border-orange-200' },
              { name: 'Leaflet Maps', desc: lt.techLeaflet, color: 'bg-green-50 text-green-600 border-green-200' },
              { name: 'SSE Real-time', desc: lt.techSSE, color: 'bg-purple-50 text-purple-600 border-purple-200' },
            ].map((t, i) => (
              <div key={i} className={`rounded-xl border p-5 ${t.color} hover:scale-105 transition-transform duration-300`}>
                <div className="text-lg font-bold mb-1">{t.name}</div>
                <div className="text-sm opacity-80">{t.desc}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ════════ CTA ════════ */}
      <section className="py-24 bg-gradient-to-br from-gray-50 to-primary-50/50">
        <div className="max-w-4xl mx-auto px-6 text-center">
          <div className="inline-flex items-center justify-center w-20 h-20 bg-gradient-to-br from-primary-500 to-primary-700 rounded-3xl shadow-2xl shadow-primary-500/30 mb-8">
            <Leaf className="w-10 h-10 text-white" />
          </div>
          <h2 className="text-3xl lg:text-5xl font-bold text-gray-900 mb-6">{lt.ctaTitle}</h2>
          <p className="text-lg text-gray-500 max-w-2xl mx-auto mb-10">{lt.ctaSub}</p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <Link
              to="/register"
              className="inline-flex items-center gap-2 px-10 py-4 bg-gradient-to-r from-primary-500 to-primary-600 text-white font-semibold rounded-2xl shadow-xl shadow-primary-500/30 hover:shadow-primary-500/50 hover:scale-105 transition-all duration-300 text-lg"
            >
              {lt.ctaButton}
              <ArrowRight className="w-5 h-5" />
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 px-10 py-4 bg-white text-gray-700 font-semibold rounded-2xl border border-gray-200 shadow-lg hover:border-primary-300 hover:text-primary-600 transition-all duration-300 text-lg"
            >
              {lt.signIn}
            </Link>
          </div>
          <p className="mt-6 text-sm text-gray-400">{lt.ctaNote}</p>
        </div>
      </section>

      {/* ════════ FOOTER ════════ */}
      <footer className="border-t border-gray-200 py-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Leaf className="w-5 h-5 text-primary-500" />
            <span className="font-bold text-gray-800">AgriSmart</span>
            <span className="text-sm text-gray-400">© 2026</span>
          </div>
          <div className="flex items-center gap-6 text-sm text-gray-400">
            <span>{lt.footerBuilt}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

/* Lucide doesn't export LayoutDashboard by that name in our import, use a wrapper */
function LayoutDashboardIcon(props) {
  return <BarChart3 {...props} />;
}
