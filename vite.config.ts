import { createHash } from 'node:crypto';
import { defineConfig, type Plugin } from 'vite';

/**
 * Production Content-Security-Policy, injected as a <meta> tag into the built
 * index.html only (apply: 'build'), so the dev server keeps HMR untouched and
 * the source index.html carries no policy that would drift from the bundle.
 *
 * What the policy has to allow, verified against the code and the build:
 * - script-src 'self': no inline scripts or handlers exist; Vite emits only
 *   external module chunks. No 'unsafe-eval': PixiJS would generate shader
 *   code with eval, so src/main.ts loads the 'pixi.js/unsafe-eval' patch
 *   module (CSP-safe implementations) before creating the renderer.
 * - style-src-attr 'unsafe-inline': unavoidable today. index.html carries
 *   ~300 style="..." attributes and the UI templates ~600 more; removing the
 *   allowance means moving all of them to classes first. This is the one
 *   declared residual.
 * - style-src-elem 'self' + sha256 of the single inline <style> block, so
 *   injected <style> elements stay blocked. The hash is computed over the
 *   final built HTML because Vite minifies that block (its hash differs from
 *   the source file), which also keeps it correct if the block ever changes.
 * - style-src is only a fallback for engines without style-src-elem/-attr;
 *   where those exist they take precedence over it.
 * - connect-src: PeerJS is constructed without a host, so signalling goes to
 *   the PeerJS cloud (https://0.peerjs.com for the id lookup, wss:// for the
 *   socket). STUN/TURN (iceServers) is WebRTC and not governed by CSP. If a
 *   self-hosted PeerServer or TURN relay is adopted, extend this list.
 * - img/media blob: and data:: PixiJS textures and the replay/map downloads
 *   use object URLs; audio is synthesised with WebAudio (no media files).
 * - worker-src 'self' blob:: no web workers today; kept so a future bundled
 *   or inline worker does not silently break under the policy.
 *
 * A <meta> policy cannot express frame-ancestors, report-uri or sandbox.
 * If the production host can set headers, serve this same policy plus
 * frame-ancestors 'none' as a Content-Security-Policy header; the meta tag
 * stays as the host-agnostic floor. COOP/COEP remain dev/preview-only below.
 */
function productionCsp(): Plugin {
  return {
    name: 'production-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const styleHashes = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(
          ([, css]) => `'sha256-${createHash('sha256').update(css).digest('base64')}'`,
        );
        const policy = [
          "default-src 'self'",
          "script-src 'self'",
          "style-src 'self' 'unsafe-inline'",
          `style-src-elem 'self' ${styleHashes.join(' ')}`.trim(),
          "style-src-attr 'unsafe-inline'",
          "img-src 'self' data: blob:",
          "font-src 'self' data:",
          "connect-src 'self' https://0.peerjs.com wss://0.peerjs.com",
          "media-src 'self' data: blob:",
          "worker-src 'self' blob:",
          "manifest-src 'self'",
          "object-src 'none'",
          "frame-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join('; ');
        const meta = `<meta http-equiv="Content-Security-Policy" content="${policy}" />`;
        // The policy only governs what follows it, so it goes first in <head>.
        return html.replace(/<head>/, `<head>\n    ${meta}`);
      },
    },
  };
}

export default defineConfig({
  plugins: [productionCsp()],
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
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('pixi.js')) {
              return 'vendor-pixi';
            }
            if (id.includes('peerjs')) {
              return 'vendor-peerjs';
            }
            if (id.includes('three')) {
              return 'vendor-three';
            }
            if (id.includes('lucide')) {
              return 'vendor-lucide';
            }
            return 'vendor-common';
          }
        },
      },
    },
  },
});
