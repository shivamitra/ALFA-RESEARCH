import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const VIRTUAL_FIREBASE_FALLBACK_ID = 'virtual:alfa-firebase-applet-fallback';
const RESOLVED_VIRTUAL_FIREBASE_FALLBACK_ID = `\0${VIRTUAL_FIREBASE_FALLBACK_ID}`;

function isExternalStrictFirebaseBuild(): boolean {
  const explicitRequire =
    (process.env.VITE_REQUIRE_EXPLICIT_FIREBASE_CONFIG ?? '').trim().toLowerCase() === 'true';
  const isVercelEnv =
    process.env.VERCEL === '1' || (process.env.VERCEL ?? '').trim().toLowerCase() === 'true';
  const rawAppEnv = (process.env.VITE_APP_ENV ?? '').trim().toLowerCase();
  const isExternalAppEnv =
    rawAppEnv === 'production' || rawAppEnv === 'staging' || rawAppEnv === 'preview';
  const explicitProjectId = (process.env.VITE_FIREBASE_PROJECT_ID ?? '').trim();
  const isExternalProjectOverride =
    explicitProjectId.length > 0 && explicitProjectId !== 'omega-safeguard-r2sm5';

  return explicitRequire || isVercelEnv || isExternalAppEnv || isExternalProjectOverride;
}

export default defineConfig(() => {
  return {
    plugins: [
      {
        name: 'alfa-firebase-applet-fallback',
        resolveId(id: string): string | null {
          if (id === VIRTUAL_FIREBASE_FALLBACK_ID) {
            return RESOLVED_VIRTUAL_FIREBASE_FALLBACK_ID;
          }
          return null;
        },
        load(id: string): string | null {
          if (id !== RESOLVED_VIRTUAL_FIREBASE_FALLBACK_ID) {
            return null;
          }

          // H-2: Never read or bundle legacy firebase-applet-config.json into Vercel
          // Preview/Production or any external strict build.
          if (isExternalStrictFirebaseBuild()) {
            return [
              'export const ALLOW_LEGACY_APPLET_FALLBACK = false;',
              'export const LEGACY_APPLET_FIREBASE_CONFIG = {};',
            ].join('\n');
          }

          const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
          let parsed: Record<string, unknown> = {};
          if (fs.existsSync(configPath)) {
            try {
              parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as Record<string, unknown>;
            } catch {
              parsed = {};
            }
          }

          return [
            'export const ALLOW_LEGACY_APPLET_FALLBACK = true;',
            `export const LEGACY_APPLET_FIREBASE_CONFIG = ${JSON.stringify(parsed)};`,
          ].join('\n');
        },
      },
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
