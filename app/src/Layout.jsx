import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { Home, Wallet, Plus, Users, Building2, ShoppingBag } from 'lucide-react';
import { MARKET_ENABLED } from './market/config';

export default function Layout({ children }) {
  const location = useLocation();

  // Main navigation (Phase 10): Market joins the bottom bar between Add and
  // Rentals — one entry, no duplicate: the Home "Shop & save" tiles still open the
  // same market. Rentals stays: the property gateway links to its board.
  const navItems = [
    { name: 'Home', icon: Home, path: createPageUrl('Home') },
    { name: 'Bills', icon: Wallet, path: createPageUrl('Bills') },
    { name: 'Add', icon: Plus, path: createPageUrl('QuickAdd'), isCenter: true },
    ...(MARKET_ENABLED ? [{ name: 'Market', icon: ShoppingBag, path: '/market', match: '/market' }] : []),
    { name: 'Rentals', icon: Building2, path: createPageUrl('LocationInsights') + '?tab=rentals', match: createPageUrl('LocationInsights') },
    { name: 'Family', icon: Users, path: createPageUrl('Family') },
  ];

  return (
    <div className="min-h-screen bg-primary text-white pb-24" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <style>{`
        :root {
          --primary: #0a0e27;
          --accent: #14b8a6;
          --accent-dark: #0d9488;
          --card-bg: #151b3d;
          --border: #1f2640;
        }
      `}</style>

      <div className="max-w-md mx-auto">{children}</div>

      <nav className="fixed bottom-0 left-0 right-0 bg-card border-t border-line z-40" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }} data-testid="main-nav">
        <div className="max-w-md mx-auto px-6 py-3 flex items-center justify-around">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.path === '/' ? location.pathname === '/' : location.pathname.startsWith(item.match || item.path);

            if (item.isCenter) {
              return (
                <Link key={item.name} to={item.path} className="flex flex-col items-center -mt-8" aria-label="Add">
                  <div className="nav-add w-14 h-14 rounded-full bg-teal-500 flex items-center justify-center shadow-lg shadow-teal-500/50">
                    <Icon className="w-7 h-7 text-white" strokeWidth={2.6} />
                  </div>
                </Link>
              );
            }

            return (
              <Link key={item.name} to={item.path} className="flex flex-col items-center gap-1">
                <Icon className={`w-6 h-6 ${isActive ? 'text-teal-400' : 'text-gray-400'}`} strokeWidth={isActive ? 2.3 : 2} fill={isActive ? 'currentColor' : 'none'} fillOpacity={isActive ? 0.2 : 0} />
                <span className={`text-xs ${isActive ? 'text-teal-400' : 'text-gray-400'}`}>{item.name}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
