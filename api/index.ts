import { createApp } from '../server.js';

/**
 * Single Vercel Serverless Function entry point for all `/api/*` routes.
 *
 * - Runs Express directly via `createApp()` without invoking `app.listen()`.
 * - Retires the Cloud Run proxy secret requirement (`requireProxySecret: false`)
 *   while enforcing Vercel Edge client-IP extraction, strict same-origin / explicit
 *   cross-origin validation, safe rewrite URL reconstruction, 64 KB payload caps,
 *   and fail-closed Firebase Admin credential checks.
 */
const app = createApp({
  apiOnlyMode: true,
  requireProxySecret: false,
  trustVercelClientIp: true,
  enforceOriginProtection: true,
  normalizeVercelRewritePath: true,
});

export default app;
