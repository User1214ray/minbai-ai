import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  preview: {host: '127.0.0.1', port: 5198, strictPort: true}
});
