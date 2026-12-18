import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense } from 'react';

const client = new QueryClient();
const Studio = lazy(() => import('../pages/Studio'));
const Viewer = lazy(() => import('../pages/Viewer'));

export function App() {
  const Page = window.location.pathname === '/viewer' ? Viewer : Studio;
  return (
    <QueryClientProvider client={client}>
      <Suspense fallback={<p>불러오는 중…</p>}>
        <Page />
      </Suspense>
    </QueryClientProvider>
  );
}
