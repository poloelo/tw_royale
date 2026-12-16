import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';

/** Version montrée au menu (branche · commit · date de construction), pour vérifier qu'on joue la bonne. */
function build(): string {
  const git = (cmd: string) => { try { return execSync(`git ${cmd}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return '?'; } };
  const dirty = git('status --porcelain') ? ' (modifié)' : '';
  return `${git('rev-parse --abbrev-ref HEAD')} · ${git('rev-parse --short HEAD')}${dirty} · ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`;
}

export default defineConfig({
  // chemins relatifs : la version construite (npm run build) marche sous n'importe quel dossier d'un serveur statique
  base: './',
  server: { port: 5173, host: true },
  define: { __BUILD__: JSON.stringify(build()) },
});
