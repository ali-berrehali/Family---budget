import React, { useEffect, lazy, Suspense } from 'react';
import { HashRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Layout from './Layout';
import { ConfirmHost } from './components/ui';
import { runAllowanceCatchUp, runIncomeCatchUp, getDB } from './api/store';
import { getBills } from './api/selectors';
import { getDueReminders, notifyDueBills } from './components/domain/reminders';
import Reports from './pages/Reports';
import FamilySync from './pages/FamilySync';
import { startSync, syncNow, getSyncState } from './sync/sync';
import Home from './pages/Home';
import Bills from './pages/Bills';
import AddExpense from './pages/AddExpense';
import AddIncome from './pages/AddIncome';
import QuickAdd from './pages/QuickAdd';
import Budget from './pages/Budget';
import BankAccounts from './pages/BankAccounts';
import AccountSettings from './pages/AccountSettings';
import LocationInsights from './pages/LocationInsights';
import Family from './pages/Family';
import KidDetail from './pages/KidDetail';
import Transactions from './pages/Transactions';
import ScanReceipt from './pages/ScanReceipt';
import Subscriptions from './pages/Subscriptions';
import Goals from './pages/Goals';
import Split from './pages/Split';
import Advisor from './pages/Advisor';
import Guide from './pages/Guide';
// Market pages are lazy-loaded (Phase 12): the main chunk was 543 kB, over the
// 500 kB warning, and Market is ten routes the user may never open. React.lazy
// is already in React — no new dependency. The demo preview code (demo.js) also
// stays out of the initial bundle this way: it only loads on /market/preview.
const Market = lazy(() => import('./pages/Market'));
const MarketCategories = lazy(() => import('./pages/MarketCategories'));
const MarketDeal = lazy(() => import('./pages/MarketDeal'));
const MarketCoupons = lazy(() => import('./pages/MarketCoupons'));
const MarketRewards = lazy(() => import('./pages/MarketRewards'));
const MarketMerchants = lazy(() => import('./pages/MarketMerchants'));
const MarketFavorites = lazy(() => import('./pages/MarketFavorites'));
const MarketSearch = lazy(() => import('./pages/MarketSearch'));
const MarketPreview = lazy(() => import('./pages/MarketPreview'));
const MarketAdmin = lazy(() => import('./pages/MarketAdmin'));
import { MARKET_ENABLED } from './market/config';
import './market/market.css';
import LockScreen from './components/LockScreen';
import Welcome from './components/Welcome';
import IOSInstallBanner from './components/IOSInstall';
import { applyTheme, usePrefs } from './device/prefs';

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

function checkReminders() {
  const db = getDB();
  if (!db.settings.notificationsEnabled) return;
  notifyDueBills(getDueReminders(getBills(db), db.settings.reminderDays ?? 2), db.settings.currencySymbol);
}

export default function App() {
  const prefs = usePrefs();
  useEffect(() => {
    applyTheme();
    if (prefs.theme !== 'system' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    mq.addEventListener?.('change', applyTheme);
    return () => mq.removeEventListener?.('change', applyTheme);
  }, [prefs.theme, prefs.design]);
  useEffect(() => {
    startSync();
    // When sharing, get the family's latest data before paying allowances so two phones don't both pay.
    if (getSyncState().connected) syncNow().finally(() => { runIncomeCatchUp(); runAllowanceCatchUp(); checkReminders(); });
    else { runIncomeCatchUp(); runAllowanceCatchUp(); checkReminders(); }
    const onVis = () => { if (document.visibilityState === 'visible') { runIncomeCatchUp(); checkReminders(); } };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
  return (
    <HashRouter>
      <ScrollTop />
      <ConfirmHost />
      <Welcome />
      <LockScreen />
      <IOSInstallBanner />
      <Layout>
        {/* Suspense covers the lazy Market routes (Phase 12); every other route is
            statically imported, so this fallback only ever shows while a Market
            chunk loads — including offline, where the chunk simply never arrives
            and the fallback stays instead of a blank screen. */}
        <Suspense fallback={<div className="p-6 text-center text-gray-400">Loading…</div>}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/bills" element={<Bills />} />
          <Route path="/addexpense" element={<AddExpense />} />
          <Route path="/addincome" element={<AddIncome />} />
          <Route path="/quickadd" element={<QuickAdd />} />
          <Route path="/budget" element={<Budget />} />
          <Route path="/bankaccounts" element={<BankAccounts />} />
          <Route path="/managecards" element={<Navigate to="/bankaccounts" replace />} />
          <Route path="/accountsettings" element={<AccountSettings />} />
          <Route path="/locationinsights" element={<LocationInsights />} />
          <Route path="/family" element={<Family />} />
          <Route path="/kiddetail" element={<KidDetail />} />
          <Route path="/transactions" element={<Transactions />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/familysync" element={<FamilySync />} />
          <Route path="/scanreceipt" element={<ScanReceipt />} />
          <Route path="/subscriptions" element={<Subscriptions />} />
          <Route path="/goals" element={<Goals />} />
          <Route path="/split" element={<Split />} />
          <Route path="/advisor" element={<Advisor />} />
          <Route path="/guide" element={<Guide />} />
          <Route path="/market" element={MARKET_ENABLED ? <Market /> : <Navigate to="/" replace />} />
          <Route path="/market/categories" element={MARKET_ENABLED ? <MarketCategories /> : <Navigate to="/" replace />} />
          <Route path="/market/deal/:id" element={MARKET_ENABLED ? <MarketDeal /> : <Navigate to="/" replace />} />
          <Route path="/market/coupons" element={MARKET_ENABLED ? <MarketCoupons /> : <Navigate to="/" replace />} />
          <Route path="/market/rewards" element={MARKET_ENABLED ? <MarketRewards /> : <Navigate to="/" replace />} />
          <Route path="/market/merchant/:name" element={MARKET_ENABLED ? <MarketMerchants /> : <Navigate to="/" replace />} />
          <Route path="/market/favorites" element={MARKET_ENABLED ? <MarketFavorites /> : <Navigate to="/" replace />} />
          <Route path="/market/search" element={MARKET_ENABLED ? <MarketSearch /> : <Navigate to="/" replace />} />
          <Route path="/market/preview" element={MARKET_ENABLED ? <MarketPreview /> : <Navigate to="/" replace />} />
          <Route path="/market/preview/:id" element={MARKET_ENABLED ? <MarketPreview /> : <Navigate to="/" replace />} />
          <Route path="/market/preview/merchant/:name" element={MARKET_ENABLED ? <MarketPreview /> : <Navigate to="/" replace />} />
          <Route path="/market/admin" element={MARKET_ENABLED ? <MarketAdmin /> : <Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </Layout>
    </HashRouter>
  );
}
