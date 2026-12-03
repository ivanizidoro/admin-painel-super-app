import React from 'react';
import { createRoot } from 'react-dom/client';
import PlatformAdmin from './PlatformAdmin';
import './styles.css';

const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
if (basePath && (window.location.pathname === basePath || window.location.pathname === `${basePath}/`)) {
  window.history.replaceState(null, '', `${basePath}/platform`);
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode><PlatformAdmin /></React.StrictMode>
);
