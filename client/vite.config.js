import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

// In development the browser talks to Vite (port 5173); Vite forwards /api calls to the Express server.
// That keeps everything on one origin, so the login cookie "just works".
//
// "npm run dev:https" serves the app at https://localhost:5173 with a self-signed certificate
// (the browser warns once: click "Advanced" > "Proceed"). Xendit only sends patients back to
// https addresses, so this mode lets the payment page return to /payment/success by itself.
export default defineConfig(({ mode }) => ({
  // Read the project's single .env (one folder up). Only variables starting with VITE_ reach the
  // browser, so secrets (DB password, Supabase SECRET key, Xendit key) never do.
  envDir: '..',
  plugins: [react(), ...(mode === 'https' ? [basicSsl()] : [])],
  server: {
    port: 5173,
    // In https mode, also listen on the Wi-Fi address so a phone can open the app (camera scanning).
    host: mode === 'https' ? true : undefined,
    proxy: { '/api': { target: 'http://localhost:5000', changeOrigin: false } },
  },
}));
