import React from 'react';
import { createRoot } from 'react-dom/client';
import PlatformAdmin from './PlatformAdmin';
import './styles.css';

if (window.location.pathname === '/admin' || window.location.pathname === '/admin/') {
  window.history.replaceState(null, '', '/admin/platform');
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode><PlatformAdmin /></React.StrictMode>
);
