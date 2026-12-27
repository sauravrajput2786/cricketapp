import { api } from '../api.js';

export const pushSupported = 'serviceWorker' in navigator && 'PushManager' in window && import.meta.env.PROD;

export async function currentSubscription() {
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

export async function turnOnPush(matchId) {
  const { publicKey } = await api('/push/key');
  if (!publicKey) throw new Error('Wicket alerts are not set up on this server.');
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new Error('Allow notifications in your browser settings to get wicket alerts.');
  }
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
  await api(`/matches/${matchId}/push`, { method: 'POST', body: { subscription } });
}

export async function turnOffPush() {
  const subscription = await currentSubscription();
  if (!subscription) return;
  await api('/matches/demo/push', { method: 'DELETE', body: { endpoint: subscription.endpoint } });
  await subscription.unsubscribe();
}
