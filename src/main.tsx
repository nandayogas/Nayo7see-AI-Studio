import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

// Tema awal sebelum render pertama (default dark ungu neon), hindari flash putih.
try {
  document.documentElement.dataset.theme =
    localStorage.getItem('nayo7see-theme') === 'light' ? 'light' : 'dark';
} catch {
  document.documentElement.dataset.theme = 'dark';
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
