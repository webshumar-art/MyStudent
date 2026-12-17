/**
 * Safe URL validation helpers shared across MyStudent modules.
 * Prevents javascript:, vbscript:, data:text/html and other unsafe URI schemes.
 */

export function sanitizeSafeHttpOrAppUrl(raw: unknown, maxLen = 500): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/api/files/')) {
    return trimmed.slice(0, maxLen);
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, maxLen);
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeQuizImageSource(raw: unknown, maxLen = 32000): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Inline SVG string (e.g. geometry diagram) -> convert cleanly into safe image/svg+xml data URI
  // after stripping scripts and inline event handlers, so callers render via <img> (never innerHTML).
  if (trimmed.startsWith('<svg')) {
    const stripped = trimmed
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject>/gi, '')
      .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/javascript:/gi, '')
      .slice(0, maxLen);
    return `data:image/svg+xml;utf8,${encodeURIComponent(stripped)}`;
  }

  if (trimmed.startsWith('data:image/svg+xml')) {
    const decoded = decodeURIComponent(trimmed);
    if (/<script/i.test(decoded) || /\son[a-z]+=/i.test(decoded) || /javascript:/i.test(decoded)) {
      return null;
    }
    return trimmed.slice(0, maxLen);
  }

  if (trimmed.startsWith('data:image/png;base64,') || trimmed.startsWith('data:image/jpeg;base64,') || trimmed.startsWith('data:image/webp;base64,')) {
    return trimmed.slice(0, maxLen);
  }

  return sanitizeSafeHttpOrAppUrl(trimmed, maxLen);
}
