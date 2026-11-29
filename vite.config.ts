import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `vite build --mode artifact` produces one self-contained HTML file for a hosted preview link.
export default defineConfig(({ mode }) => ({
  // Set by CI for GitHub Pages (e.g. /fuel-log/); '/' for local dev and other hosts.
  base: mode === 'artifact' ? './' : process.env.BASE_PATH ?? '/',
  plugins:
    mode === 'artifact'
      ? [react(), viteSingleFile()]
      : [
          react(),
          VitePWA({
            registerType: 'autoUpdate',
            // Let the API and Cloudflare Access login/logout pages reach the network.
            workbox: { navigateFallbackDenylist: [/^\/api\//, /^\/cdn-cgi\//] },
            includeAssets: ['icon.svg', 'apple-touch-icon.png'],
            manifest: {
              name: 'Fuel Log',
              short_name: 'Fuel Log',
              description: 'Track fill-ups, fuel economy and spend.',
              theme_color: '#07090c',
              background_color: '#07090c',
              display: 'standalone',
              start_url: '.',
              scope: '.',
              icons: [
                { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
                { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
                // Full-bleed artwork with the glyph inside the safe zone, so Android can mask it.
                { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
                { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
              ],
            },
          }),
        ],
  build: mode === 'artifact' ? { outDir: 'dist-artifact', assetsInlineLimit: 1_000_000 } : undefined,
  test: { environment: 'node' },
}) as any);
