import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Leaf, Globe, Check, X, Zap, Crown, Rocket, Building2,
  ArrowRight, Smartphone, Monitor, Cpu, HelpCircle, ChevronDown, ChevronUp,
  Droplets, Sprout, CloudSun, Radar, Bug, MessageCircle, BarChart3, Bell, Shield, Menu
} from 'lucide-react';
import useLangStore from '../stores/langStore';

/* ───── Toggle switch ───── */
function BillingToggle({ annual, setAnnual, t }) {
  return (
    <div className="flex items-center justify-center gap-4 mb-12">
      <span className={`text-sm font-medium ${!annual ? 'text-gray-900' : 'text-gray-400'}`}>{t.monthly}</span>
      <button
        onClick={() => setAnnual(!annual)}
        className={`relative w-14 h-7 rounded-full transition-colors duration-300 cursor-pointer ${annual ? 'bg-primary-500' : 'bg-gray-300'}`}
      >
        <div className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow-md transition-transform duration-300 ${annual ? 'translate-x-7.5' : 'translate-x-0.5'}`} />
      </button>
      <span className={`text-sm font-medium ${annual ? 'text-gray-900' : 'text-gray-400'}`}>
        {t.annual}
        <span className="ml-1.5 px-2 py-0.5 bg-primary-100 text-primary-700 text-xs font-bold rounded-full">{t.save20}</span>
      </span>
    </div>
  );
}

/* ───── FAQ item ───── */
function FaqItem({ q, a }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border border-gray-200 rounded-xl overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-6 py-4 text-left cursor-pointer hover:bg-gray-50 transition-colors"
      >
        <span className="font-medium text-gray-900 pr-4">{q}</span>
        {open ? <ChevronUp className="w-5 h-5 text-gray-400 shrink-0" /> : <ChevronDown className="w-5 h-5 text-gray-400 shrink-0" />}
      </button>
      {open && (
        <div className="px-6 pb-4 text-sm text-gray-500 leading-relaxed border-t border-gray-100 pt-3">
          {a}
        </div>
      )}
    </div>
  );
}

export default function PricingPage() {
  const { lang, t, setLang } = useLangStore();
  const pt = t.pricing;
  const [annual, setAnnual] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const navLinks = [
    { label: pt.navPlans, href: '#plans' },
    { label: pt.navHardware, href: '#hardware' },
    { label: pt.navCompare, href: '#compare' },
    { label: pt.navFaq, href: '#faq' },
  ];

  const plans = [
    {
      key: 'free',
      icon: Sprout,
      name: pt.freeName,
      tagline: pt.freeTagline,
      price: 0,
      annualPrice: 0,
      color: 'from-gray-500 to-gray-600',
      borderColor: 'border-gray-200 hover:border-gray-300',
      badge: null,
      cta: pt.freeBtn,
      ctaStyle: 'bg-gray-900 text-white hover:bg-gray-800',
      platforms: ['mobile'],
      features: [
        { text: pt.feat_mobileApp, included: true },
        { text: pt.feat_1farm, included: true },
        { text: pt.feat_weather, included: true },
        { text: pt.feat_basicAlerts, included: true },
        { text: pt.feat_cropCalendar, included: true },
        { text: pt.feat_communitySupport, included: true },
        { text: pt.feat_webDashboard, included: false },
        { text: pt.feat_aiAssistant, included: false },
        { text: pt.feat_droneMonitoring, included: false },
        { text: pt.feat_iotSensors, included: false },
      ],
    },
    {
      key: 'growth',
      icon: Rocket,
      name: pt.growthName,
      tagline: pt.growthTagline,
      price: 49,
      annualPrice: 39,
      color: 'from-primary-500 to-primary-600',
      borderColor: 'border-primary-200 hover:border-primary-400 ring-2 ring-primary-100',
      badge: pt.popular,
      cta: pt.growthBtn,
      ctaStyle: 'bg-gradient-to-r from-primary-500 to-primary-600 text-white shadow-lg shadow-primary-500/30 hover:shadow-primary-500/50',
      platforms: ['mobile', 'web'],
      features: [
        { text: pt.feat_mobileApp, included: true },
        { text: pt.feat_webDashboard, included: true },
        { text: pt.feat_unlimitedFarms, included: true },
        { text: pt.feat_weather, included: true },
        { text: pt.feat_advancedAlerts, included: true },
        { text: pt.feat_cropPlanning, included: true },
        { text: pt.feat_aiAssistant, included: true },
        { text: pt.feat_diseaseAI, included: true },
        { text: pt.feat_resourceTracking, included: true },
        { text: pt.feat_droneMonitoring, included: false },
        { text: pt.feat_iotSensors, included: false },
      ],
    },
    {
      key: 'pro',
      icon: Crown,
      name: pt.proName,
      tagline: pt.proTagline,
      price: 149,
      annualPrice: 119,
      color: 'from-amber-500 to-orange-500',
      borderColor: 'border-amber-200 hover:border-amber-400',
      badge: pt.bestValue,
      cta: pt.proBtn,
      ctaStyle: 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-lg shadow-amber-500/30 hover:shadow-amber-500/50',
      platforms: ['mobile', 'web', 'hardware'],
      features: [
        { text: pt.feat_everythingGrowth, included: true, bold: true },
        { text: pt.feat_droneMonitoring, included: true },
        { text: pt.feat_iotSensors, included: true },
        { text: pt.feat_hardwareKit, included: true },
        { text: pt.feat_realtimeSim, included: true },
        { text: pt.feat_sseStreaming, included: true },
        { text: pt.feat_autoIrrigation, included: true },
        { text: pt.feat_prioritySupport, included: true },
        { text: pt.feat_apiAccess, included: true },
      ],
    },
    {
      key: 'enterprise',
      icon: Building2,
      name: pt.entName,
      tagline: pt.entTagline,
      price: -1,
      annualPrice: -1,
      color: 'from-indigo-500 to-purple-600',
      borderColor: 'border-indigo-200 hover:border-indigo-400',
      badge: null,
      cta: pt.entBtn,
      ctaStyle: 'bg-gradient-to-r from-indigo-500 to-purple-600 text-white shadow-lg shadow-indigo-500/30 hover:shadow-indigo-500/50',
      platforms: ['mobile', 'web', 'hardware'],
      features: [
        { text: pt.feat_everythingPro, included: true, bold: true },
        { text: pt.feat_unlimitedHardware, included: true },
        { text: pt.feat_whiteLabel, included: true },
        { text: pt.feat_dedicatedManager, included: true },
        { text: pt.feat_customIntegrations, included: true },
        { text: pt.feat_sla, included: true },
        { text: pt.feat_onboarding, included: true },
        { text: pt.feat_multiTenant, included: true },
      ],
    },
  ];

  const hwAddons = [
    { icon: Droplets, name: pt.hw_soilKit, desc: pt.hw_soilKitDesc, price: '199', unit: pt.hw_oneTime },
    { icon: CloudSun, name: pt.hw_weatherStation, desc: pt.hw_weatherStationDesc, price: '349', unit: pt.hw_oneTime },
    { icon: Radar, name: pt.hw_droneKit, desc: pt.hw_droneKitDesc, price: '89', unit: pt.hw_perMonth },
    { icon: Cpu, name: pt.hw_gateway, desc: pt.hw_gatewayDesc, price: '129', unit: pt.hw_oneTime },
  ];

  const faqs = [
    { q: pt.faq1q, a: pt.faq1a },
    { q: pt.faq2q, a: pt.faq2a },
    { q: pt.faq3q, a: pt.faq3a },
    { q: pt.faq4q, a: pt.faq4a },
    { q: pt.faq5q, a: pt.faq5a },
  ];

  return (
    <div className="min-h-screen bg-white overflow-x-hidden">

      {/* ════════ NAV ════════ */}
      <nav className="fixed top-0 inset-x-0 z-50 bg-white/80 backdrop-blur-xl border-b border-gray-100">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link to="/landing" className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="w-9 h-9 shrink-0 bg-gradient-to-br from-primary-500 to-primary-700 rounded-xl flex items-center justify-center shadow-lg shadow-primary-500/30">
              <Leaf className="w-5 h-5 text-white" />
            </div>
            <span className="text-lg sm:text-xl font-bold text-gray-900 truncate">AgriSmart</span>
          </Link>
          <div className="hidden md:flex items-center gap-8 text-sm font-medium text-gray-600">
            <a href="#plans" className="hover:text-primary-600 transition-colors">{pt.navPlans}</a>
            <a href="#hardware" className="hover:text-primary-600 transition-colors">{pt.navHardware}</a>
            <a href="#compare" className="hover:text-primary-600 transition-colors">{pt.navCompare}</a>
            <a href="#faq" className="hover:text-primary-600 transition-colors">{pt.navFaq}</a>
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
              {pt.signIn}
            </Link>
            <Link to="/register" className="hidden sm:inline-flex px-5 py-2 bg-gradient-to-r from-primary-500 to-primary-600 text-white text-sm font-medium rounded-xl shadow-lg shadow-primary-500/30 hover:shadow-primary-500/50 transition-all whitespace-nowrap">
              {pt.getStarted}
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
                to="/landing"
                onClick={() => setMenuOpen(false)}
                className="rounded-lg px-3 py-2 hover:bg-primary-50 hover:text-primary-700 transition-colors"
              >
                AgriSmart
              </Link>
              <Link
                to="/register"
                onClick={() => setMenuOpen(false)}
                className="mt-2 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-primary-500 to-primary-600 px-4 py-2.5 font-semibold text-white shadow-lg shadow-primary-500/25"
              >
                {pt.getStarted}
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        )}
      </nav>

      {/* ════════ HERO ════════ */}
      <section className="relative pt-32 pb-10 lg:pt-40 lg:pb-14">
        <div className="absolute inset-0 -z-10">
          <div className="absolute top-20 left-10 w-72 h-72 bg-primary-200/30 rounded-full blur-3xl animate-pulse" />
          <div className="absolute top-40 right-10 w-96 h-96 bg-accent-200/20 rounded-full blur-3xl animate-pulse" style={{ animationDelay: '1s' }} />
        </div>
        <div className="max-w-4xl mx-auto px-6 text-center">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-primary-50 border border-primary-200 rounded-full text-sm text-primary-700 font-medium mb-6">
            <Zap className="w-4 h-4" />
            {pt.heroBadge}
          </div>
          <h1 className="text-4xl lg:text-6xl font-extrabold text-gray-900 leading-tight mb-6">
            {pt.heroTitle1}{' '}
            <span className="bg-gradient-to-r from-primary-500 to-accent-500 bg-clip-text text-transparent">{pt.heroTitle2}</span>
          </h1>
          <p className="text-lg text-gray-500 max-w-2xl mx-auto mb-4">{pt.heroSub}</p>
        </div>
      </section>

      {/* ════════ PLANS ════════ */}
      <section id="plans" className="py-16">
        <div className="max-w-7xl mx-auto px-6">
          <BillingToggle annual={annual} setAnnual={setAnnual} t={pt} />

          <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-6">
            {plans.map((plan) => {
              const price = annual ? plan.annualPrice : plan.price;
              return (
                <div key={plan.key} className={`relative bg-white rounded-2xl border ${plan.borderColor} p-6 flex flex-col transition-all duration-300 hover:shadow-xl hover:-translate-y-1`}>
                  {plan.badge && (
                    <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-4 py-1 bg-gradient-to-r from-primary-500 to-primary-600 text-white text-xs font-bold rounded-full shadow-lg">
                      {plan.badge}
                    </div>
                  )}

                  {/* Icon & name */}
                  <div className={`inline-flex items-center justify-center w-12 h-12 rounded-xl bg-gradient-to-br ${plan.color} mb-4 self-start`}>
                    <plan.icon className="w-6 h-6 text-white" />
                  </div>
                  <h3 className="text-xl font-bold text-gray-900">{plan.name}</h3>
                  <p className="text-sm text-gray-400 mb-4">{plan.tagline}</p>

                  {/* Price */}
                  <div className="mb-6">
                    {price === 0 ? (
                      <div className="flex items-baseline gap-1">
                        <span className="text-4xl font-extrabold text-gray-900">{pt.free}</span>
                      </div>
                    ) : price === -1 ? (
                      <div className="flex items-baseline gap-1">
                        <span className="text-3xl font-extrabold text-gray-900">{pt.custom}</span>
                      </div>
                    ) : (
                      <div className="flex items-baseline gap-1">
                        <span className="text-4xl font-extrabold text-gray-900">{price}</span>
                        <span className="text-lg font-medium text-gray-400">{pt.currency}</span>
                        <span className="text-sm text-gray-400">/{pt.mo}</span>
                      </div>
                    )}
                    {annual && price > 0 && (
                      <p className="text-xs text-primary-600 mt-1">{pt.billedAnnually}</p>
                    )}
                  </div>

                  {/* Platforms */}
                  <div className="flex items-center gap-2 mb-5 pb-5 border-b border-gray-100">
                    {plan.platforms.includes('mobile') && (
                      <span className="flex items-center gap-1 px-2 py-0.5 text-xs font-medium bg-blue-50 text-blue-600 rounded-md">
                        <Smartphone className="w-3 h-3" /> {pt.mobile}
                      </span>
                    )}
                    {plan.platforms.includes('web') && (
                      <span className="flex items-center gap-1 px-2 py-0.5 text-xs font-medium bg-purple-50 text-purple-600 rounded-md">
                        <Monitor className="w-3 h-3" /> {pt.web}
                      </span>
                    )}
                    {plan.platforms.includes('hardware') && (
                      <span className="flex items-center gap-1 px-2 py-0.5 text-xs font-medium bg-amber-50 text-amber-600 rounded-md">
                        <Cpu className="w-3 h-3" /> {pt.hardware}
                      </span>
                    )}
                  </div>

                  {/* Features */}
                  <ul className="space-y-3 mb-8 flex-1">
                    {plan.features.map((f, i) => (
                      <li key={i} className="flex items-start gap-2.5">
                        {f.included ? (
                          <Check className="w-4 h-4 text-primary-500 mt-0.5 shrink-0" />
                        ) : (
                          <X className="w-4 h-4 text-gray-300 mt-0.5 shrink-0" />
                        )}
                        <span className={`text-sm ${f.included ? (f.bold ? 'font-semibold text-gray-900' : 'text-gray-600') : 'text-gray-400'}`}>
                          {f.text}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {/* CTA */}
                  <Link
                    to="/register"
                    className={`w-full py-3 rounded-xl font-semibold text-center transition-all duration-300 hover:scale-[1.02] ${plan.ctaStyle}`}
                  >
                    {plan.cta}
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ════════ HARDWARE ADD-ONS ════════ */}
      <section id="hardware" className="py-24 bg-gradient-to-b from-gray-50/50 to-white">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-14">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-amber-50 border border-amber-200 rounded-full text-sm text-amber-700 font-medium mb-4">
              <Cpu className="w-4 h-4" />
              {pt.hwBadge}
            </div>
            <h2 className="text-3xl lg:text-4xl font-bold text-gray-900 mb-4">{pt.hwTitle}</h2>
            <p className="text-gray-500 max-w-2xl mx-auto">{pt.hwSub}</p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {hwAddons.map((hw, i) => (
              <div key={i} className="bg-white rounded-2xl border border-gray-200 p-6 hover:border-amber-300 hover:shadow-lg transition-all duration-300 hover:-translate-y-1">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 flex items-center justify-center mb-4">
                  <hw.icon className="w-6 h-6 text-white" />
                </div>
                <h3 className="text-lg font-semibold text-gray-900 mb-1">{hw.name}</h3>
                <p className="text-sm text-gray-400 mb-4 leading-relaxed">{hw.desc}</p>
                <div className="flex items-baseline gap-1">
                  <span className="text-2xl font-bold text-gray-900">{hw.price}</span>
                  <span className="text-sm text-gray-400">{pt.currency}</span>
                  <span className="text-xs text-gray-400 ml-1">{hw.unit}</span>
                </div>
              </div>
            ))}
          </div>

          <p className="text-center text-sm text-gray-400 mt-8">{pt.hwNote}</p>
        </div>
      </section>

      {/* ════════ COMPARISON TABLE ════════ */}
      <section id="compare" className="py-24">
        <div className="max-w-6xl mx-auto px-6">
          <div className="text-center mb-14">
            <h2 className="text-3xl lg:text-4xl font-bold text-gray-900 mb-4">{pt.compareTitle}</h2>
            <p className="text-gray-500">{pt.compareSub}</p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b-2 border-gray-200">
                  <th className="text-left py-4 pr-4 font-medium text-gray-500 w-1/3">{pt.compareFeature}</th>
                  <th className="py-4 px-3 font-bold text-gray-600 text-center">{pt.freeName}</th>
                  <th className="py-4 px-3 font-bold text-primary-600 text-center">{pt.growthName}</th>
                  <th className="py-4 px-3 font-bold text-amber-600 text-center">{pt.proName}</th>
                  <th className="py-4 px-3 font-bold text-indigo-600 text-center">{pt.entName}</th>
                </tr>
              </thead>
              <tbody>
                {[
                  [pt.cmp_mobileApp, true, true, true, true],
                  [pt.cmp_webDashboard, false, true, true, true],
                  [pt.cmp_farms, '1', pt.cmp_unlimited, pt.cmp_unlimited, pt.cmp_unlimited],
                  [pt.cmp_weatherData, pt.cmp_basic, pt.cmp_full, pt.cmp_full, pt.cmp_full],
                  [pt.cmp_alerts, pt.cmp_basic, pt.cmp_advanced, pt.cmp_advanced, pt.cmp_custom],
                  [pt.cmp_cropPlanning, pt.cmp_calendar, pt.cmp_full, pt.cmp_full, pt.cmp_full],
                  [pt.cmp_aiAssistant, false, true, true, true],
                  [pt.cmp_voiceOCR, false, true, true, true],
                  [pt.cmp_diseaseAI, false, true, true, true],
                  [pt.cmp_resources, false, true, true, true],
                  [pt.cmp_drones, false, false, true, true],
                  [pt.cmp_iotHardware, false, false, true, true],
                  [pt.cmp_realtimeSim, false, false, true, true],
                  [pt.cmp_autoIrrigation, false, false, true, true],
                  [pt.cmp_api, false, false, true, true],
                  [pt.cmp_whiteLabel, false, false, false, true],
                  [pt.cmp_sla, false, false, false, true],
                  [pt.cmp_support, pt.cmp_community, pt.cmp_email, pt.cmp_priority, pt.cmp_dedicated],
                ].map((row, i) => (
                  <tr key={i} className="border-b border-gray-100 hover:bg-gray-50/50">
                    <td className="py-3 pr-4 font-medium text-gray-700">{row[0]}</td>
                    {[1, 2, 3, 4].map(col => (
                      <td key={col} className="py-3 px-3 text-center">
                        {row[col] === true ? (
                          <Check className="w-5 h-5 text-primary-500 mx-auto" />
                        ) : row[col] === false ? (
                          <X className="w-5 h-5 text-gray-300 mx-auto" />
                        ) : (
                          <span className="text-gray-600 text-xs font-medium">{row[col]}</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ════════ FAQ ════════ */}
      <section id="faq" className="py-24 bg-gradient-to-b from-gray-50/50 to-white">
        <div className="max-w-3xl mx-auto px-6">
          <div className="text-center mb-14">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-gray-100 border border-gray-200 rounded-full text-sm text-gray-600 font-medium mb-4">
              <HelpCircle className="w-4 h-4" />
              {pt.faqBadge}
            </div>
            <h2 className="text-3xl lg:text-4xl font-bold text-gray-900 mb-4">{pt.faqTitle}</h2>
          </div>
          <div className="space-y-3">
            {faqs.map((f, i) => <FaqItem key={i} q={f.q} a={f.a} />)}
          </div>
        </div>
      </section>

      {/* ════════ BOTTOM CTA ════════ */}
      <section className="py-20 bg-gradient-to-br from-primary-600 via-primary-700 to-primary-800 relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-10 left-10 w-40 h-40 border border-white rounded-full" />
          <div className="absolute bottom-10 right-20 w-64 h-64 border border-white rounded-full" />
        </div>
        <div className="max-w-4xl mx-auto px-6 text-center relative z-10">
          <h2 className="text-3xl lg:text-4xl font-bold text-white mb-4">{pt.bottomCtaTitle}</h2>
          <p className="text-primary-200 mb-8 max-w-xl mx-auto">{pt.bottomCtaSub}</p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <Link
              to="/register"
              className="inline-flex items-center gap-2 px-8 py-3.5 bg-white text-primary-700 font-semibold rounded-2xl shadow-xl hover:scale-105 transition-all duration-300"
            >
              {pt.bottomCtaBtn}
              <ArrowRight className="w-5 h-5" />
            </Link>
            <Link
              to="/landing"
              className="inline-flex items-center gap-2 px-8 py-3.5 border-2 border-white/30 text-white font-semibold rounded-2xl hover:bg-white/10 transition-all duration-300"
            >
              {pt.bottomCtaBack}
            </Link>
          </div>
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
          <div className="text-sm text-gray-400">{pt.footerText}</div>
        </div>
      </footer>
    </div>
  );
}
