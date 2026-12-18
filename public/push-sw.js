const APP_BASE_PATH = '/BPHC-Cab-Pool/';
const DEFAULT_ICON = '/BPHC-Cab-Pool/pwa-192x192.png';

function sanitizeNotificationUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return APP_BASE_PATH;
  }
  try {
    const parsed = new URL(rawUrl, self.location.origin);
    if (
      parsed.origin === self.location.origin &&
      parsed.pathname.startsWith(APP_BASE_PATH)
    ) {
      return parsed.pathname + parsed.search + parsed.hash;
    }
  } catch {
    // Fall back to safe base path
  }
  return APP_BASE_PATH;
}

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { body: event.data.text() };
    }
  }

  const title =
    typeof payload.title === 'string' && payload.title.trim()
      ? payload.title.trim().slice(0, 120)
      : 'BPHC Cab Pool';
  const body =
    typeof payload.body === 'string' && payload.body.trim()
      ? payload.body.trim().slice(0, 240)
      : 'You have a new cab pool update.';
  const url = sanitizeNotificationUrl(payload.url);
  const tag =
    typeof payload.tag === 'string' && payload.tag.trim()
      ? payload.tag.trim().slice(0, 80)
      : 'bphc-cab-pool-alert';

  const isChatMessage =
    payload.type === 'chat_message' || tag.startsWith('chat-');

  // Wrap async client visibility check + showNotification inside event.waitUntil
  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      const visibleClients = windowClients.filter(
        (client) => client.visibilityState === 'visible' || client.focused === true
      );

      // Suppress popup notifications for incoming chat messages while user is active on the app
      if (isChatMessage && visibleClients.length > 0) {
        for (const client of visibleClients) {
          client.postMessage({
            type: 'CHAT_PUSH_RECEIVED',
            payload: { title, body, url, tag },
          });
        }
        return;
      }

      await self.registration.showNotification(title, {
        body,
        icon: DEFAULT_ICON,
        badge: DEFAULT_ICON,
        data: { url },
        tag,
        renotify: true,
      });
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const targetUrl = sanitizeNotificationUrl(event.notification?.data?.url);

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      const messageType = targetUrl.includes('bugs=open')
        ? 'OPEN_BUG_INBOX'
        : 'OPEN_MY_RIDES';

      for (const client of windowClients) {
        if (client.url.includes(APP_BASE_PATH) && 'focus' in client) {
          await client.focus();
          client.postMessage({ type: messageType, url: targetUrl });
          return;
        }
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    })()
  );
});
