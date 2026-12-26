/**
 * Verification uploads are the biggest requests players send. Only a few are accepted at the same moment, and this
 * runs before the body is read, so a burst of uploads cannot fill the server's memory.
 */
import type { NextFunction, Request, Response } from 'express';

export const MAX_UPLOADS_AT_ONCE = 3;

export function uploadGate(max = MAX_UPLOADS_AT_ONCE) {
  let running = 0;
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.method !== 'POST') return next();
    if (running >= max) {
      res.status(503).set('Retry-After', '10').json({ error: 'Many uploads right now. Please try again in a few seconds.' });
      return;
    }
    running++;
    res.once('close', () => running--);
    next();
  };
}
