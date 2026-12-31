import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Standard desktop dev URL: http://localhost:5173/ (required for official YouTube music embeds;
// raw IPv4 origins like 127.0.0.1 or LAN IPs trigger YouTube UNPLAYABLE/Error 150 on licensed tracks).
// host: true keeps LAN access available for mobile UI testing while localhost handles YouTube embeds.
// Local /api/* proxies prevent iOS Safari Universal Links & strip Apple's HSTS/attachment headers!
function configureAppleProxy(proxy) {
  proxy.on('proxyReq', (proxyReq) => {
    // CRITICAL: Apple returns 301 -> musics:// if the request has an iPhone Safari User-Agent!
    proxyReq.setHeader('user-agent', 'VibeStream/1.0');
    proxyReq.removeHeader('referer');
    proxyReq.removeHeader('origin');
    proxyReq.removeHeader('sec-fetch-site');
    proxyReq.removeHeader('sec-fetch-mode');
    proxyReq.removeHeader('sec-fetch-dest');
  });
  proxy.on('proxyRes', (proxyRes) => {
    delete proxyRes.headers['content-disposition'];
    delete proxyRes.headers['strict-transport-security'];
    if (proxyRes.headers['content-type']?.includes('javascript')) {
      proxyRes.headers['content-type'] = 'application/json; charset=utf-8';
    }
  });
}

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    proxy: {
      '/api/itunes': {
        target: 'https://itunes.apple.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/itunes/, ''),
        configure: configureAppleProxy,
      },
      '/api/lrclib': {
        target: 'https://lrclib.net',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/lrclib/, ''),
        configure: configureAppleProxy,
      },
    },
  },
})
