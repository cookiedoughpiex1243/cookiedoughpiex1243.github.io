self.addEventListener('push', event => {
    let data = {};
    try { data = event.data ? event.data.json() : {}; } catch (_) {}
    const title = data.title || 'Updates';
    const body = data.body || 'Updates available.';
    if (data.body && /^(0|0\.0+) updates available\.$/.test(data.body)) return;
    event.waitUntil(self.registration.showNotification(title, {
        body,
        icon: '/resources/favicon.ico',
        badge: '/resources/favicon.ico',
        tag: 'chat-updates',
        renotify: true,
        data: { url: '/jchat.html' },
    }));
});

self.addEventListener('notificationclick', event => {
    event.notification.close();
    event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows => {
        const existing = windows.find(client => 'focus' in client);
        return existing ? existing.focus() : clients.openWindow(event.notification.data?.url || '/');
    }));
});
