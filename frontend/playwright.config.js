import { defineConfig, devices } from '@playwright/test';

/**
 * E2E browser tests for Vybe.
 *
 * Requires the local stack to be running:
 *   - Frontend dev server  : http://localhost:3000  (VITE_API_BASE/VITE_WS_BASE → :8080)
 *   - Backend (Spring Boot): http://localhost:8080  (test profile)
 *   - Media server (LiveKit): ws://localhost:7880
 *   - Redis + PostgreSQL (backend dependencies)
 *
 * The real voice-call test signs up two users and places an actual media call
 * between two browser contexts. We use the system Chrome (channel: 'chrome')
 * so no Playwright browser download is required, and pass Chromium flags that
 * replace the real microphone with a fake audio device — this is what makes a
 * genuine WebRTC publish/subscribe flow possible in an automated browser.
 */
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1, // two real users share one backend + one LiveKit room — keep serial
  timeout: 120_000,
  expect: { timeout: 20_000 },
  retries: 1,

  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'playwright-report' }]
  ],

  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:3000',
    channel: 'chrome',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    // Fake audio/video so getUserMedia() succeeds without a real mic/camera.
    launchOptions: {
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        '--autoplay-policy=no-user-gesture-required',
        // Local WebRTC: without these, headless Chrome hides its local IPs
        // behind mDNS (.local) hostnames that a local media server cannot
        // resolve, and ICE never establishes ("could not establish pc
        // connection"). Exposing real candidates is required for the
        // two-user voice call against the loopback LiveKit server.
        '--disable-features=WebRtcHideLocalIpsWithMdns',
        '--force-webrtc-ip-handling-policy=default',
        '--allow-insecure-localhost'
      ]
    }
  },

  projects: [
    {
      name: 'voice-call',
      use: { ...devices['Desktop Chrome'] }
    }
  ]
});
