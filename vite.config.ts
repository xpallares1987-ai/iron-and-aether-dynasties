import { defineConfig } from 'vite';
import { visualizer } from 'rollup-plugin-visualizer';

const isAnalyze = process.env.ANALYZE === 'true';

export default defineConfig({
  plugins: isAnalyze
    ? [
        visualizer({
          filename: 'dist/bundle-stats.html',
          template: 'treemap',
          gzipSize: true,
          brotliSize: true,
          open: false,
        }),
        visualizer({
          filename: 'dist/bundle-stats.json',
          template: 'raw-data',
          gzipSize: true,
          brotliSize: true,
          open: false,
        }),
      ]
    : [],
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  preview: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  build: {
    target: 'esnext',
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // Priority 30: Third-party vendor libraries stay cleanly isolated & cacheable.
            // Note: three, peerjs, and d3 are ONLY referenced by dynamically imported
            // subsystems, so they remain strictly on-demand lazy chunks.
            {
              name: 'vendor-pixi',
              test: /[\\/]node_modules[\\/]pixi\.js[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-three',
              test: /[\\/]node_modules[\\/]three[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-peerjs',
              test: /[\\/]node_modules[\\/]peerjs[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-lucide',
              test: /[\\/]node_modules[\\/]lucide[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-d3',
              test: /[\\/]node_modules[\\/]d3(-[a-z]+)?[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-common',
              test: /[\\/]node_modules[\\/]/,
              priority: 20,
            },
            // Priority 10: Core eagerly-booted engine layers split by domain.
            // Lazy subsystems (modals, codex, campaign, map editor, replay viewer,
            // tournament, multiplayer lobby, 3D renderer, SpectatorArmyHUD, and
            // DOM modal controllers) are intentionally excluded so they remain async.
            {
              name: 'engine-ecs',
              test: /[\\/]src[\\/]ecs[\\/]/,
              priority: 10,
            },
            {
              name: 'engine-combat-ai',
              test: /[\\/]src[\\/](combat|ai|entities|pathfinding)[\\/]/,
              priority: 10,
            },
            {
              name: 'engine-ui-hud',
              test: (id: string) => {
                const normalized = id.replace(/\\/g, '/');
                return (
                  (normalized.includes('/src/ui/commands/') || normalized.includes('/src/ui/hud/')) &&
                  !normalized.includes('SpectatorArmyHUD')
                );
              },
              priority: 10,
            },
          ],
        },
      },
    },
  },
});
