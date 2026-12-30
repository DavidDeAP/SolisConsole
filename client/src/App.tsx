import { ControllerView } from './views/controller/ControllerView';
import { TvShell } from './views/TvShell';

export function App() {
  const path = typeof window !== 'undefined' ? window.location.pathname : '/';

  if (path.startsWith('/play') || path.startsWith('/sim')) {
    return <ControllerView />;
  }

  return <TvShell />;
}
