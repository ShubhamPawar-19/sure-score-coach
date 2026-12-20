import type { Request, Response, NextFunction } from 'express';
import { DEMO_ONLY_UPLOAD_MESSAGE, isDemoOnlyMode } from '../lib/config.ts';

/**
 * Server-side guard that blocks real credit report uploads, manual real-data entry,
 * and dispute document attachments whenever DEMO_ONLY_MODE is enabled.
 */
export function requireUploadsAllowed(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  if (isDemoOnlyMode()) {
    res.status(403).json({
      error: DEMO_ONLY_UPLOAD_MESSAGE,
      code: 'DEMO_ONLY_MODE',
    });
    return;
  }
  next();
}
