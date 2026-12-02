import type { NextFunction, Request, Response } from 'express';
import type { AuthRequest } from './auth.ts';

interface RateBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateBucket>();

// Periodic cleanup so memory never grows unboundedly
setInterval(() => {
  const cutoff = Date.now() - 15 * 60 * 1000;
  for (const [key, bucket] of buckets.entries()) {
    bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);
    if (bucket.timestamps.length === 0) {
      buckets.delete(key);
    }
  }
}, 5 * 60 * 1000).unref();

export function createRateLimiter(options: {
  name: string;
  windowMs: number;
  maxRequests: number;
  keyBy?: 'ip' | 'userOrIp';
  errorMessage?: string;
}) {
  const { name, windowMs, maxRequests, keyBy = 'userOrIp', errorMessage } = options;

  return (req: Request, res: Response, next: NextFunction) => {
    const authReq = req as AuthRequest;
    const forwarded = req.headers['x-forwarded-for'];
    const rawIp = Array.isArray(forwarded)
      ? forwarded[0]
      : typeof forwarded === 'string'
      ? forwarded.split(',')[0]
      : req.ip || req.socket.remoteAddress || 'unknown';

    const actorKey =
      keyBy === 'userOrIp' && authReq.profile?.id
        ? `u:${authReq.profile.id}`
        : `ip:${String(rawIp).trim()}`;

    const bucketKey = `${name}:${actorKey}`;
    const now = Date.now();
    const cutoff = now - windowMs;

    const bucket = buckets.get(bucketKey) || { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

    if (bucket.timestamps.length >= maxRequests) {
      return res.status(429).json({
        error:
          errorMessage ||
          'Has realizado demasiadas solicitudes en poco tiempo. Espera unos momentos e inténtalo de nuevo.',
        code: 'RATE_LIMITED',
      });
    }

    bucket.timestamps.push(now);
    buckets.set(bucketKey, bucket);
    next();
  };
}
