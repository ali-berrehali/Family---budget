import React, { useEffect } from 'react';
import { HashRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Layout from './Layout';
import { ConfirmHost } from './components/ui';
import { runAllowanceCatchUp } from './api/store';
import Home from './pages/Home';
import Bills from './pages/Bills';
import AddExpense from './pages/AddExpense';
import AddIncome from './pages/AddIncome';
import QuickAdd from './pages/QuickAdd';
import Budget from './pages/Budget';
import BankAccounts from './pages/BankAccounts';
import ManageCards from './pages/ManageCards';
import AccountSettings from './pages/AccountSettings';
import LocationInsights from './pages/LocationInsights';
import Family from './pages/Family';
import KidDetail from './pages/KidDetail';
import Transactions from './pages/Transactions';

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

export default function App() {
  useEffect(() => { runAllowanceCatchUp(); }, []);
  return (
    <HashRouter>
      <ScrollTop />
      <ConfirmHost />
      <Layout>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/bills" element={<Bills />} />
          <Route path="/addexpense" element={<AddExpense />} />
          <Route path="/addincome" element={<AddIncome />} />
          <Route path="/quickadd" element={<QuickAdd />} />
          <Route path="/budget" element={<Budget />} />
          <Route path="/bankaccounts" element={<BankAccounts />} />
          <Route path="/managecards" element={<ManageCards />} />
          <Route path="/accountsettings" element={<AccountSettings />} />
          <Route path="/locationinsights" element={<LocationInsights />} />
          <Route path="/family" element={<Family />} />
          <Route path="/kiddetail" element={<KidDetail />} />
          <Route path="/transactions" element={<Transactions />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </HashRouter>
  );
}
