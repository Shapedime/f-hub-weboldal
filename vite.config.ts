import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Run the PHP API next to Vite: php -S 127.0.0.1:8000 -t public
    proxy: {
      '/api': 'http://127.0.0.1:8000',
      '/beach-volley/room.php': 'http://127.0.0.1:8000',
      '/beach-volley/unity-build.php': 'http://127.0.0.1:8000',
    },
  },
})
