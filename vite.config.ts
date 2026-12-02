import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig, type Plugin } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function disableHmrClientPlugin(): Plugin {
  return {
    name: 'disable-hmr-client-ws',
    apply: 'serve',
    configureServer(server) {
      if (process.env.ENABLE_HMR === 'true') return;
      server.middlewares.use('/@vite/client', async (_req, res, next) => {
        try {
          const result = await server.transformRequest('/@vite/client');
          if (!result?.code) return next();
          const patched = result.code
            .replace(/transport\.connect\(createHMRHandler\(handleMessage\)\);?/g, '')
            .replace(/setupForwardConsoleHandler\(transport,\s*forwardConsole\);?/g, '');
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(patched);
        } catch {
          next();
        }
      });
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), disableHmrClientPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      hmr: process.env.ENABLE_HMR === 'true',
      ws: process.env.ENABLE_HMR === 'true' ? {} : false,
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
