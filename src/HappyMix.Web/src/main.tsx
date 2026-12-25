import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { MotionConfig } from 'motion/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'sonner';
import './styles.css';
import { ApiError } from './api/client';
import { serverQueries } from './api/queries';
import { startTexts } from './lib/i18n';
import { colorBrowserBar, shownBase, useTheme } from './lib/theme';
import { createAppRouter } from './router';

const queries = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      // Going back to a page shows it as it was at once, while it asks whether something changed.
      gcTime: 30 * 60_000,
      // Trying again helps when the connection or the bot fails, not when the answer is no.
      retry: (failures, error) =>
        failures < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    },
  },
});
// The server's name, people and menu are asked for together with the session instead of after it.
const opened = location.pathname.match(/^\/app\/servers\/(\d+)/)?.[1];
if (opened) {
  const { details, people, navigation } = serverQueries(opened);
  void queries.prefetchQuery(details);
  void queries.prefetchQuery(people);
  void queries.prefetchQuery(navigation);
}
const router = createAppRouter(queries);

// After a release, parts of the page from the old version are gone: load the new one.
addEventListener('vite:preloadError', () => location.reload());

function App() {
  useTheme();
  return (
    <QueryClientProvider client={queries}>
      <MotionConfig reducedMotion="user">
        <RouterProvider router={router} />
        <Toaster
          theme={shownBase()}
          position="bottom-center"
          mobileOffset={{ bottom: 88 }}
          toastOptions={{
            className: 'font-sans! rounded-card! border-border-strong! bg-surface! text-text! shadow-float!',
          }}
        />
      </MotionConfig>
    </QueryClientProvider>
  );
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
