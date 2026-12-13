import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Backend Spring Boot (REST /api/v1). Trình duyệt gọi cùng origin → proxy, không cần CORS khi chạy dev.
// Đổi bằng biến môi trường: VITE_BACKEND_URL=http://localhost:8080
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const backend = env.VITE_BACKEND_URL || 'http://localhost:8080';
  return {
    plugins: [react()],
    server: { port: 5173, proxy: { '/api': { target: backend, changeOrigin: true } } },
    preview: { port: 4173, proxy: { '/api': { target: backend, changeOrigin: true } } },
    test: { environment: 'node', include: ['src/**/*.test.ts'] },
  };
});
