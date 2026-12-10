import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Dev server runs on :3000 (same origin as the legacy app) so Google OAuth
// origins and the backend's CORS allowlist keep working unchanged. The app
// talks to the Spring Boot backend on :8080 cross-origin with credentials.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    dedupe: ['react', 'react-dom']
  },
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react-dom/client',
      'zustand',
      'react-router-dom',
      'react-hook-form',
      'lucide-react'
    ]
  },
  server: {
    port: 3000,
    // Keep the origin fixed: Google OAuth origins, the backend CORS allowlist
    // and the __Host- session cookie domain all assume localhost:3000.
    strictPort: true
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    // livekit-client is lazy-loaded (only when a call starts) and sits in its
    // own chunk; silence the size warning for it.
    chunkSizeWarningLimit: 900
  }
});
