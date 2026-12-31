// Shows Purl's reminders, also when the site is closed. It stores nothing and never touches the page's own requests.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let m = {}; try { m = e.data.json(); } catch { /* an empty push still has to show something */ }
  const nudge = /^(job|late):/.test(m.tag ?? '');
  e.waitUntil(self.registration.showNotification(m.title ?? 'Purl has news about your day', { body: m.body ?? '', icon: '/icon-192.png', badge: '/badge.png', tag: m.tag, data: { url: m.url ?? '/app' },
    actions: nudge ? [{ action: 'open', title: 'Open my day' }, { action: 'help', title: 'Something went wrong' }] : [] }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const url = new URL(e.action === 'help' ? '/app#help' : e.notification.data?.url ?? '/app', self.location.origin); if (url.origin !== self.location.origin) return;
  e.waitUntil((async () => { const tab = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find((c) => new URL(c.url).pathname === '/app'); if (tab) { await tab.focus(); tab.postMessage({ go: url.hash }); } else await self.clients.openWindow(url.href); })());
});
