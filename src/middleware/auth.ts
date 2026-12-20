import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

function verifyTestBearerToken(token: string): DecodedIdToken | null {
  if (process.env['NODE_ENV'] !== 'test') return null;
  const secret = process.env['E2E_TEST_AUTH_SECRET']?.trim();
  if (!secret || !token.startsWith('e2e:')) return null;

  const parts = token.split(':');
  if (parts.length !== 3) return null;
  const [, payloadB64, signatureHex] = parts;
  if (!payloadB64 || !signatureHex) return null;

  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(payloadB64)
    .digest('hex');

  const sigBuf = Buffer.from(signatureHex, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      uid?: string;
      email?: string;
      name?: string;
    };
    if (!parsed.uid || !parsed.email) return null;
    return {
      uid: parsed.uid,
      email: parsed.email,
      name: parsed.name,
    } as unknown as DecodedIdToken;
  } catch {
    return null;
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty authentication token' });
    return;
  }

  const testUser = verifyTestBearerToken(token);
  if (testUser) {
    req.user = testUser;
    next();
    return;
  }

  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (error) {
    const code =
      typeof (error as { code?: unknown })?.code === 'string'
        ? (error as { code: string }).code
        : error instanceof Error
          ? error.name
          : 'verification_error';
    console.error(`Token verification failed (${code})`);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
  }
};
