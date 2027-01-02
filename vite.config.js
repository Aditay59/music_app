import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const tuneboxOrigin = new URL(env.TUNEBOX_API_ORIGIN || 'http://127.0.0.1:3000');
  if (tuneboxOrigin.hostname === 'localhost') tuneboxOrigin.hostname = '127.0.0.1';
  const tunebox = (rewrite) => ({ target: tuneboxOrigin.origin, changeOrigin: true, rewrite });

  return {
    plugins: [react()],
    server: {
      host: true,
      port: 5173,
      strictPort: true,
      proxy: {
        '/api/tunebox/': tunebox((path) => path.replace('/api/tunebox', '/api/v1/vibestream')),
        '/api/yt-search-backup': tunebox((path) => path.replace('/api/', '/api/v1/vibestream/backup/')),
        '/api/serper-search': tunebox((path) => path.replace('/api/', '/api/v1/vibestream/backup/')),
        '/api/tavily-search': tunebox((path) => path.replace('/api/', '/api/v1/vibestream/backup/')),
        '/api/brave-search': tunebox((path) => path.replace('/api/', '/api/v1/vibestream/backup/')),
        '/api/dataforseo-search': tunebox((path) => path.replace('/api/', '/api/v1/vibestream/backup/')),
        '/api/tunebox-media': tunebox((path) => path.replace('/api/tunebox-media', '/api/v1/tracks')),
      },
    },
  };
})
