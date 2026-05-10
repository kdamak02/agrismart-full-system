/* global process */
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const proxyTarget = env.VITE_API_URL || 'http://localhost:5000'
  const jetsonProxyTarget = env.JETSON_PROXY_TARGET_URL || 'http://172.20.10.2:5000'

  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        '/api': {
          target: proxyTarget,
          changeOrigin: true,
        },
        '/jetson-irrigation': {
          target: jetsonProxyTarget,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/jetson-irrigation/, ''),
        },
      },
    },
  }
})
