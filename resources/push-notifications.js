const PUSH_API_URL = 'https://josh-backend-om8q.onrender.com';
function authHeaders() {
  const token = sessionStorage.getItem('tabToken');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    return Uint8Array.from([...rawData].map(char => char.charCodeAt(0)));
}

async function getPushRegistration() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        throw new Error('This browser does not support web push notifications.');
    }
    if (!window.isSecureContext) {
        throw new Error('Web push requires HTTPS or localhost.');
    }
    // The service worker is deliberately served by the site, so it can receive pushes while the site is closed.
    const registration = await navigator.serviceWorker.register('/push-service-worker.js', { scope: '/' });
    await navigator.serviceWorker.ready;
    return registration;
}

async function enablePushNotifications() {
    let setupStep = 'starting';
    try {
        setupStep = 'registering service worker';
        const registration = await getPushRegistration();
        setupStep = 'requesting notification permission';
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
            throw new Error('Notification permission was not granted.');
        }

        setupStep = 'fetching the VAPID public key';
        const keyResponse = await fetch(`${PUSH_API_URL}/api/push/vapid-public-key`);
        if (!keyResponse.ok) throw new Error('Push notifications are not configured on the server.');
        const { publicKey } = await keyResponse.json();
        setupStep = 'creating the browser push subscription';
        let subscription = await registration.pushManager.getSubscription();
        if (!subscription) {
            const applicationServerKey = urlBase64ToUint8Array(publicKey);
            subscription = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey,
            });
        }

        setupStep = 'saving the push subscription';
        const user = sessionStorage.getItem('user');
        const response = await fetch(`${PUSH_API_URL}/api/push/subscribe`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json', ...authHeaders() },
            body: JSON.stringify({ subscription: subscription.toJSON() }),
        });
        if (!response.ok) throw new Error('The push subscription could not be saved.');
        sendSystemMessage('Push notifications enabled.');
    } catch (error) {
        console.error(`Push notification setup failed while ${setupStep}:`, error);
        const browserHint = /Brave/i.test(navigator.userAgent)
            ? ' Brave may block push services when Shields or Google services are disabled.'
            : '';
        sendSystemMessage(`Push notifications could not be enabled while ${setupStep}: ${error.message}.${browserHint}`);
    }
}

async function disablePushNotifications() {
    try {
        const registration = await getPushRegistration();
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) await subscription.unsubscribe();
        const user = sessionStorage.getItem('user');
        await fetch(`${PUSH_API_URL}/api/push/subscribe/${encodeURIComponent(user)}`, { method: 'DELETE', credentials: 'include', headers: authHeaders() });
        sendSystemMessage('Push notifications disabled.');
    } catch (error) {
        console.error('Push notification disable failed:', error);
        sendSystemMessage(`Push notifications could not be disabled: ${error.message}`);
    }
}

window.enablePushNotifications = enablePushNotifications;
window.disablePushNotifications = disablePushNotifications;
