/**
 * Notifications locales facultatives. Elles sont affichées par le navigateur à l'ouverture
 * de l'application (au plus une fois par jour). Aucune notification serveur (push) n'est
 * envoyée : cela nécessiterait un service externe configuré.
 */
export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export async function askPermission(): Promise<NotificationPermission> {
  if (!notificationsSupported()) return 'denied';
  return Notification.requestPermission();
}

export async function showLocalNotification(title: string, body: string, url = '/rappels') {
  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  const reg = await navigator.serviceWorker?.getRegistration();
  const options: NotificationOptions & { data?: unknown } = { body, icon: '/icons/icon-192.png', badge: '/icons/favicon-32.png', tag: 'mboolo-daily', data: { url } };
  if (reg) await reg.showNotification(title, options);
  else new Notification(title, options);
}
