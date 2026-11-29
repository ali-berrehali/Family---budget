import React from 'react';
import ReactDOM from 'react-dom/client';
import { initSecureStore, secureFlush } from './device/secureStore';
import { registerPWA } from './pwa';
import './index.css';

registerPWA();
// Saved data is encrypted on the phone: decrypt it first, then load the app (which reads it at import time).
initSecureStore().finally(async () => {
  const { default: App } = await import('./App');
  ReactDOM.createRoot(document.getElementById('root')).render(<App />);
});
// Make sure the last change is written before the app goes to the background.
document.addEventListener('visibilitychange', () => { if (document.hidden) secureFlush(); });
