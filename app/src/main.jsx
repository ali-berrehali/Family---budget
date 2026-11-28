import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { registerPWA } from './pwa';
import './index.css';
registerPWA();
ReactDOM.createRoot(document.getElementById('root')).render(<App />);
