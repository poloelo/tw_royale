import { defineConfig } from 'vite';

export default defineConfig({
  // chemins relatifs : la version construite (npm run build) marche sous n'importe quel dossier d'un serveur statique
  base: './',
  server: { port: 5173, host: true },
});
