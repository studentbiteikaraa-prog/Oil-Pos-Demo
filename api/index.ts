// Vercel Serverless Function entry point for the single-project demo deploy.
// Exports the compiled Express app with no app.listen(), no cron jobs, and no disk writes.
// In serverless mode (process.env.VERCEL === '1'), uploads use memoryStorage and SQLite is never used.
import type { IncomingMessage, ServerResponse } from 'http';
import app from '../backend/dist/server';

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return (app as any)(req, res);
}
