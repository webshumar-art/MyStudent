import dns from 'node:dns/promises';
import net from 'node:net';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const version = net.isIP(clean);
  if (!version) return true;

  if (version === 4) {
    const parts = clean.split('.').map((n) => Number.parseInt(n, 10));
    if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  // IPv6
  if (clean === '::' || clean === '::1') return true;
  if (clean.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(clean.slice('::ffff:'.length));
  }
  if (clean.startsWith('fc') || clean.startsWith('fd')) return true; // ULA fc00::/7
  if (clean.startsWith('fe8') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) {
    return true; // fe80::/10 link-local
  }
  if (clean.startsWith('ff')) return true; // multicast
  return false;
}

export function validateExternalUrlSyntax(rawUrl: string): URL {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new Error('Introduce un enlace HTTP o HTTPS válido.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('El enlace introducido no tiene un formato de URL válido.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Solo se admiten enlaces con protocolo http:// o https://.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('No se admiten credenciales incrustadas dentro de la URL.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost')
  ) {
    throw new Error('No se permite acceder a direcciones locales o internas.');
  }
  if (net.isIP(hostname) && isPrivateOrReservedIp(hostname)) {
    throw new Error('La dirección IP del enlace pertenece a una red privada o reservada.');
  }
  return parsed;
}

export async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  const parsed = validateExternalUrlSyntax(rawUrl);
  const host = parsed.hostname;
  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Dirección IP no permitida para análisis externo.');
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error('No se pudo resolver el dominio del enlace.');
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error('El dominio apunta a una dirección de red privada o no pública.');
    }
  }
  return parsed;
}

export async function safeFetchPublicUrl(
  rawUrl: string,
  options: { timeoutMs?: number; maxBytes?: number; headers?: Record<string, string> } = {}
): Promise<{ finalUrl: string; contentType: string; status: number; bodyText: string }> {
  const timeoutMs = options.timeoutMs ?? 9000;
  const maxBytes = options.maxBytes ?? 1_200_000;
  let currentUrl = (await assertSafePublicUrl(rawUrl)).toString();

  for (let hop = 0; hop < 4; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'MyStudent-Connect/1.0 (+https://mystudent.app)',
          Accept: 'text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.5',
          ...(options.headers || {}),
        },
      });

      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers.get('location');
        if (!loc) {
          throw new Error('Redirección externa sin destino.');
        }
        const nextUrl = new URL(loc, currentUrl).toString();
        currentUrl = (await assertSafePublicUrl(nextUrl)).toString();
        continue;
      }

      const contentType = String(resp.headers.get('content-type') || 'text/html').toLowerCase();
      const reader = resp.body?.getReader();
      if (!reader) {
        const txt = (await resp.text()).slice(0, maxBytes);
        return { finalUrl: currentUrl, contentType, status: resp.status, bodyText: txt };
      }

      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > maxBytes) {
            chunks.push(value.subarray(0, Math.max(0, maxBytes - (total - value.byteLength))));
            await reader.cancel().catch(() => {});
            break;
          }
          chunks.push(value);
        }
      }
      const buffer = Buffer.concat(chunks);
      return {
        finalUrl: currentUrl,
        contentType,
        status: resp.status,
        bodyText: buffer.toString('utf8'),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Demasiadas redirecciones al intentar leer el enlace.');
}
