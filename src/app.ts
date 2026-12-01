import express, { type NextFunction, type Request, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { INTERNAL_DETAIL, sendProblem } from './problem.ts';
import { submissionsRouter } from './submissions.ts';
import { loginRouter } from './auth.ts';
import { labsRouter } from './labs.ts';
import { submissionsReadRouter } from './submissions-read.ts';
import { reviewQueueRouter, type SampleRng } from './review-queue.ts';
import { humanGateRouter } from './human-gate.ts';
import { labsReadRouter } from './labs-read.ts';

export interface AppOptions {
  sampleRng?: SampleRng;
}

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
// The screens load only our own scripts and styles: student code shown on a page can never run.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export function createApp(db: DatabaseSync, options: AppOptions = {}) {
  const app = express();
  app.disable('x-powered-by');
  // No global body parser: each route reads its body only after it has checked who is calling,
  // so a caller who may not use a route learns nothing from its body rules (contract §3).

  app.get('/health', (_req, res) => {
    db.prepare('SELECT 1').get();
    res.json({ ok: true });
  });

  app.use(submissionsRouter(db));
  app.use(loginRouter(db));
  app.use(labsRouter(db));
  app.use(submissionsReadRouter(db));
  app.use(reviewQueueRouter(db, options.sampleRng));
  app.use(humanGateRouter(db, options.sampleRng));
  app.use(labsReadRouter(db));
  app.use(
    express.static(PUBLIC, {
      setHeaders: (res) => res.set({ 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff' }),
    }),
  );

  app.use((req: Request, res: Response) => {
    sendProblem(res, 'not-found', `No endpoint for ${req.method} ${req.path}`);
  });

  // Anything a route did not handle is our fault.
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    console.error(err); // the stack goes to the log, never to the client
    sendProblem(res, 'internal', INTERNAL_DETAIL);
  });

  return app;
}
