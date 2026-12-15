import { apiFetch } from './api.ts';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export interface BrowserPushState {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  hasActiveSubscription: boolean;
}

export async function getBrowserPushState(): Promise<BrowserPushState> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window)
  ) {
    return { supported: false, permission: 'unsupported', hasActiveSubscription: false };
  }

  try {
    const reg =
      (await navigator.serviceWorker.getRegistration()) ||
      (await navigator.serviceWorker.getRegistration('/sw.js'));
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    return {
      supported: true,
      permission: Notification.permission,
      hasActiveSubscription: Boolean(sub),
    };
  } catch {
    return {
      supported: true,
      permission: Notification.permission,
      hasActiveSubscription: false,
    };
  }
}

export function detectFriendlyDeviceLabel(): string {
  const ua = navigator.userAgent || '';
  const browser = ua.includes('Edg')
    ? 'Edge'
    : ua.includes('Chrome')
    ? 'Chrome'
    : ua.includes('Firefox')
    ? 'Firefox'
    : ua.includes('Safari')
    ? 'Safari'
    : 'Navegador';
  const os = ua.includes('Android')
    ? 'Android'
    : ua.includes('iPhone') || ua.includes('iPad')
    ? 'iOS'
    : ua.includes('Mac')
    ? 'macOS'
    : ua.includes('Windows')
    ? 'Windows'
    : ua.includes('Linux')
    ? 'Linux'
    : 'Equipo';
  return `${browser} en ${os}`;
}

/**
 * Only called explicitly when user clicks "Activar notificaciones push" after seeing the opt-in explanation.
 */
export async function subscribeBrowserToWebPush(vapidPublicKey: string) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    throw new Error('Tu navegador no admite notificaciones Web Push.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Has bloqueado las notificaciones en el navegador. Puedes habilitarlas desde los ajustes del sitio.'
        : 'No se concedió permiso para mostrar notificaciones.'
    );
  }

  const existingReg = await navigator.serviceWorker.getRegistration();
  if (!existingReg) {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  }
  const registration = await navigator.serviceWorker.ready;

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    const keyBytes = urlBase64ToUint8Array(vapidPublicKey);
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes.buffer as ArrayBuffer,
    });
  }

  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error('La suscripción generada por el navegador está incompleta.');
  }

  return apiFetch('/api/notifications/push/subscribe', {
    method: 'POST',
    body: JSON.stringify({
      endpoint: json.endpoint,
      keys: json.keys,
      deviceLabel: detectFriendlyDeviceLabel(),
    }),
  });
}

export async function unsubscribeBrowserFromWebPush(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const reg =
    (await navigator.serviceWorker.getRegistration()) ||
    (await navigator.serviceWorker.getRegistration('/sw.js'));
  if (!reg) return;
  const sub = await reg.pushManager.getSubscription();
  if (sub) {
    await sub.unsubscribe();
  }
}
