import { getSupabaseBrowserClient } from './supabase.ts';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function getAuthToken(): Promise<string | null> {
  const supabase = await getSupabaseBrowserClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function getAuthHeaders(includeJsonContentType = true): Promise<Record<string, string>> {
  const token = await getAuthToken();
  const headers: Record<string, string> = {};
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const supabase = await getSupabaseBrowserClient();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (supabase) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data.error || 'Error de comunicación con el servidor.',
      res.status,
      data.code
    );
  }

  return data as T;
}

export async function uploadFileToServer(
  file: File,
  bucket: 'avatars' | 'groups' | 'notes' | 'portfolio' | 'resource_exchange'
): Promise<{ url: string; fileName: string }> {
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('El archivo supera el máximo permitido de 2 MB.');
  }

  const dataBase64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.readAsDataURL(file);
  });

  const res = await apiFetch<{ url: string; file: { fileName: string } }>('/api/files/upload', {
    method: 'POST',
    body: JSON.stringify({
      bucket,
      fileName: file.name,
      mimeType: file.type,
      dataBase64,
    }),
  });

  return { url: res.url, fileName: res.file.fileName };
}
