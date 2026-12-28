import type { Settings } from '../data/types.ts'

let audio: AudioContext | null = null
/** Browsers only allow sound after a tap, so this runs inside the tap that starts a timer. */
export function primeSound() {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
  } catch {
    audio = null
  }
}

function beep() {
  if (!audio || audio.state !== 'running') return
  for (const [i, hz] of [660, 880].entries()) {
    const at = audio.currentTime + i * 0.22
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.frequency.value = hz
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(0.3, at + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.18)
    osc.connect(gain).connect(audio.destination)
    osc.start(at)
    osc.stop(at + 0.2)
  }
}

export const canNotify = () => typeof Notification !== 'undefined'
export async function notifyUser(title: string, body: string, tag: string) {
  if (!canNotify() || Notification.permission !== 'granted') return
  const registration = await navigator.serviceWorker?.getRegistration()
  try {
    if (registration) await registration.showNotification(title, { body, tag, icon: '/icon-192.png' })
    else new Notification(title, { body, tag, icon: '/icon-192.png' })
  } catch {
    // Some browsers only allow notifications from an installed app. The on-screen timer still works.
  }
}

export function timerAlert(settings: Settings, text: string) {
  if (settings.timer_sound) beep()
  if (settings.timer_vibrate) navigator.vibrate?.([200, 100, 200])
  if (settings.timer_notify && document.visibilityState !== 'visible')
    void notifyUser(text, 'Open the log for your next set.', 'gymlog-timer')
}
