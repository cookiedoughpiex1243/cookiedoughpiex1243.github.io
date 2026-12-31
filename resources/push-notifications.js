const PUSH_API_URL = 'https://josh-backend-om8q.onrender.com';

function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    return Uint8Array.from([...rawData].map(char => char.charCodeAt(0)));
}

async function getPushRegistration() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        throw new Error('This browser does not support push notifications.');
    }
    // The service worker is deliberately served by the site, so it can receive pushes while the site is closed.
    return navigator.serviceWorker.register('/push-service-worker.js');
}

async function enablePushNotifications() {
    try {
        const registration = await getPushRegistration();
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
            throw new Error('Notification permission was not granted.');
        }

        const keyResponse = await fetch(`${PUSH_API_URL}/api/push/vapid-public-key`);
        if (!keyResponse.ok) throw new Error('Push notifications are not configured on the server.');
        const { publicKey } = await keyResponse.json();
        let subscription = await registration.pushManager.getSubscription();
        subscription ||= await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(publicKey),
        });

        const user = sessionStorage.getItem('user');
        const response = await fetch(`${PUSH_API_URL}/api/push/subscribe`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user, subscription: subscription.toJSON() }),
        });
        if (!response.ok) throw new Error('The push subscription could not be saved.');
        sendSystemMessage('Push notifications enabled.');
    } catch (error) {
        console.error('Push notification setup failed:', error);
        sendSystemMessage(`Push notifications could not be enabled: ${error.message}`);
    }
}

async function disablePushNotifications() {
    try {
        const registration = await getPushRegistration();
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) await subscription.unsubscribe();
        const user = sessionStorage.getItem('user');
        await fetch(`${PUSH_API_URL}/api/push/subscribe/${encodeURIComponent(user)}`, { method: 'DELETE' });
        sendSystemMessage('Push notifications disabled.');
    } catch (error) {
        console.error('Push notification disable failed:', error);
        sendSystemMessage(`Push notifications could not be disabled: ${error.message}`);
    }
}

window.enablePushNotifications = enablePushNotifications;
window.disablePushNotifications = disablePushNotifications;
