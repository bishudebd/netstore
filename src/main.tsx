import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);

// Register Service Worker only in production; clear stale dev SWs so Vite module fetches stay reliable
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    window.addEventListener(
      'load',
      () => {
        registerSW({
          immediate: true,
          onRegisterError() {
            // Silently ignore SW registration errors in restricted iframes
          },
        });
      },
      { once: true }
    );
  } else {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => {
        regs.forEach((reg) => {
          reg.unregister().catch(() => {});
        });
      })
      .catch(() => {});
  }
}
