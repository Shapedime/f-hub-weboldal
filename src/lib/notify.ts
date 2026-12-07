// Browser notifications, shown only while the site is open in a background tab.
const PREF = 'sv-notify'

export function notifySupported() {
  return typeof window !== 'undefined' && 'Notification' in window
}

export function notifyPermission(): NotificationPermission | 'unsupported' {
  return notifySupported() ? Notification.permission : 'unsupported'
}

export function notifyEnabled() {
  return notifyPermission() === 'granted' && localStorage.getItem(PREF) !== 'off'
}

export function setNotifyPreference(on: boolean) {
  localStorage.setItem(PREF, on ? 'on' : 'off')
}

export async function askNotifyPermission() {
  if (!notifySupported()) return 'unsupported'
  const result = await Notification.requestPermission()
  if (result === 'granted') setNotifyPreference(true)
  return result
}

export async function showNotification(title: string, body: string, link = '') {
  if (!notifyEnabled()) return
  const options: NotificationOptions = {
    body,
    icon: import.meta.env.BASE_URL + 'icons/icon-192.png',
    badge: import.meta.env.BASE_URL + 'icons/icon-192.png',
    tag: link || title,
    data: { link },
  }
  try {
    const registration = await navigator.serviceWorker?.getRegistration()
    if (registration) return await registration.showNotification(title, options)
    const n = new Notification(title, options)
    n.onclick = () => { window.focus(); if (link) window.location.hash = link.replace(/^#/, ''); n.close() }
  } catch { /* the browser refused */ }
}
