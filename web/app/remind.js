// Turning reminders on and off in this browser, and what the Reminders window shows.
import { esc } from './ui.js';
const raw = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const can = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const here = async () => (can() ? (await (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription()) ?? null : null);

/** What this browser can do: on, off, blocked, install (an iPhone needs the site on its home screen first) or never. */
export async function deviceState(A) { if (!can()) return iphone ? 'install' : 'never'; if (Notification.permission === 'denied') return 'blocked'; return A.devices && Notification.permission === 'granted' && (await here()) ? 'on' : 'off'; }
export async function turnOn(key) {
  const ok = await Notification.requestPermission(); if (ok !== 'granted') throw new Error(ok === 'denied' ? 'Your browser said no. You can allow notifications for this site in its settings.' : 'You need to press Allow for this to work.');
  await navigator.serviceWorker.register('/sw.js', { scope: '/' }); const reg = await navigator.serviceWorker.ready, opts = { userVisibleOnly: true, applicationServerKey: raw(key) }; let sub;
  try { sub = await reg.pushManager.subscribe(opts); }
  catch (e) { const old = await reg.pushManager.getSubscription(); if (!old) throw new Error(e.name === 'AbortError' ? 'Your browser could not reach its notification service. Check your connection and try again.' : 'This browser would not turn notifications on.'); await old.unsubscribe(); sub = await reg.pushManager.subscribe(opts); }
  const j = sub.toJSON(); return { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, zone: Intl.DateTimeFormat().resolvedOptions().timeZone };
}
export async function turnOff() { const s = await here(); if (!s) return null; const endpoint = s.endpoint; await s.unsubscribe().catch(() => {}); return endpoint; }

const SAY = { on: 'You will hear from Purl here, even when this page is closed.', off: 'A notification, even when this page is closed.', blocked: 'Notifications are blocked. Allow them for this site in your browser’s settings, then come back.',
  install: 'On an iPhone or iPad, press Share, then Add to Home Screen. Open Purl from there and turn this on.', never: 'This browser cannot show notifications.' };
export const html = (S, state, other = false) => { const A = S.alerts;
  return `<h3 id="dlg-t">Reminders</h3><p>Purl tells you before each job starts, and asks if one was missed.</p>
  <div class="ways"><div class="way"><div><b>On this device</b><span>${SAY[state]}</span></div>${['on', 'off'].includes(state) ? `<button class="sw1" type="button" role="switch" aria-checked="${state === 'on'}" aria-label="Notifications on this device" data-do="push" data-on="${state === 'on' ? 1 : ''}"><i></i></button>` : ''}</div>
  ${!A.can_mail ? '' : A.email_ok ? `<div class="way"><div><b>By email</b><span>${esc(A.email)}</span></div><button class="sw1" type="button" role="switch" aria-checked="true" aria-label="Reminders by email" data-do="mailoff"><i></i></button></div>`
    : A.email && !other ? `<div class="way tall"><div><b>By email</b><span>We sent six numbers to ${esc(A.email)}. Type them here.</span></div><div class="line"><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required aria-label="The six numbers" placeholder="123456"><button class="go">Confirm</button></div><button class="link" type="button" data-do="mailother">Use another address</button></div>`
      : `<div class="way tall"><div><b>By email</b><span>We send a code first, to check it is yours.</span></div><div class="line"><input name="email" type="email" autocomplete="email" maxlength="200" required aria-label="Your email address" placeholder="you@example.com"><button class="go">Send code</button></div></div>`}
  <div class="way"><div><b>How early</b><span>Before each job</span></div><div class="tags" role="group" aria-label="How early">${[10, 30, 60].map((n) => `<button type="button" data-do="lead" data-n="${n}" aria-pressed="${A.lead === n}">${n === 60 ? '1 hour' : `${n} min`}</button>`).join('')}</div></div></div>
  <p class="hint">You also hear the evening before, on the morning itself, and when somebody ticks a job off on the family link.${S.sample ? ' The made-up family sends none.' : ''}</p><p class="err" role="alert"></p><div class="dlg-row"><span></span><button class="plain" type="button" data-close>Close</button></div>`; };
