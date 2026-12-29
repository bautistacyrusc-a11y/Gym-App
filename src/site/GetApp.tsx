import { useState } from 'react'
import { installed, useInstall } from '../shell/install.ts'

const STEPS = {
  iPhone: ['Open this page in Safari.', 'Tap the Share button.', 'Tap Add to Home Screen, then Add.'],
  Android: ['Open this page in Chrome.', 'Tap the three dots at the top.', 'Tap Add to Home screen, then Install.'],
  Computer: ['Open this page in Chrome or Edge.', 'Click the install sign at the right end of the address bar.', 'Click Install.'],
}
type Device = keyof typeof STEPS
const mine = (): Device =>
  /android/i.test(navigator.userAgent)
    ? 'Android'
    : /iphone|ipad/i.test(navigator.userAgent) || (/mac/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
      ? 'iPhone'
      : 'Computer'

export function GetApp() {
  const [device, setDevice] = useState(mine)
  const install = useInstall()
  if (installed()) return <p className="site-panel">Vigro is already installed here.</p>
  return (
    <div className="site-panel">
      <div className="site-pick" role="group" aria-label="Your device">
        {(Object.keys(STEPS) as Device[]).map((d) => (
          <button type="button" key={d} aria-pressed={d === device} onClick={() => setDevice(d)}>
            {d}
          </button>
        ))}
      </div>
      {install && device === mine() ? (
        <button type="button" className="btn primary big" onClick={() => void install()}>
          Install Vigro
        </button>
      ) : (
        <ol className="steps">
          {STEPS[device].map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      )}
    </div>
  )
}
