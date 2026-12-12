import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import {runOneTimeCachePurgeIfNeeded} from './utils/cacheManager.ts';

runOneTimeCachePurgeIfNeeded();

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onRegisterError() {
      // Ignore registration failure in restricted/private browser frames
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
