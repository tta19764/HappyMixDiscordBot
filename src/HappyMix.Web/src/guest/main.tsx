import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles.css';
import { startTexts } from '../lib/i18n';
import { colorBrowserBar, useTheme } from '../lib/theme';
import { GuestPage } from './GuestPage';

const token = location.pathname.split('/')[2] ?? '';

function App() {
  useTheme();
  return <GuestPage token={token} />;
}

await startTexts();
colorBrowserBar();
const root = document.getElementById('root');
if (root)
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
