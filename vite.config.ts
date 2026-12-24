import { defineConfig } from 'vite';
import solidPlugin from 'vite-plugin-solid';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [solidPlugin()],
  build: {
    outDir: resolve(__dirname, 'src-tauri/generated'),
    emptyOutDir: true,
    minify: 'esbuild',
    sourcemap: false,
    lib: {
      entry: resolve(__dirname, 'bridge/main.tsx'),
      name: 'AcustikaBridge',
      formats: ['iife'],
      fileName: () => 'acustika-bridge.iife.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
