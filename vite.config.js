import { defineConfig } from 'vite';

export default defineConfig({
  // Pour un sous-dossier GitHub Pages (ex. https://user.github.io/admr-pwa/),
  // './' génère des chemins relatifs qui fonctionnent partout sans hardcoder le dépôt.
  // Si vous utilisez un nom de dépôt fixe, vous pouvez aussi écrire : '/admr-pwa/'
  base: './',
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: ['.docker.local']
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true
  }
});
