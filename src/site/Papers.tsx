import { Credits } from '../screens/Credits.tsx'
import { SiteFrame } from './Site.tsx'

export function PrivacyPage({ known }: { known: boolean }) {
  return (
    <SiteFrame title="Privacy · Vigro" known={known}>
      <main id="main" tabIndex={-1} className="site-paper">
        <h1>Privacy</h1>
        <p>This page says what Vigro keeps about you, where it is and who can see it.</p>
        <h2>What Vigro keeps</h2>
        <ul className="bullets">
          <li>Your email address and an account number, which Google gives when you sign in. Vigro never sees your Google password.</li>
          <li>What you enter: your answers about yourself, workouts, food, body measurements, goals and settings.</li>
          <li>What you post in Clips and the foods you share.</li>
          <li>An address for messages to your device, only if you turn notifications on.</li>
        </ul>
        <h2>Where it is</h2>
        <p>
          Your log is in a database at Cloudflare, the company that runs our server. A copy is on each device where you are signed in, so
          the app works offline. Signing out removes the copy from that device.
        </p>
        <h2>Who can see it</h2>
        <ul className="bullets">
          <li>Your workouts, food log and measurements are only shown to you.</li>
          <li>The person who runs Vigro can reach the database to keep it working.</li>
          <li>A Clips post shows the name you chose there, never your email address. A shared workout leaves out the weights.</li>
          <li>A shared food shows its name and numbers, never who added it.</li>
          <li>There are no advertisements, and no programs that follow you across other sites.</li>
        </ul>
        <h2>Cookies</h2>
        <p>One cookie keeps you signed in for up to 90 days. Another lasts ten minutes while you sign in with Google.</p>
        <h2>Other companies</h2>
        <p>
          Google confirms who you are when you sign in. If you connect Spotify, your device talks to Spotify directly. If you turn
          notifications on, they travel through the message service of your browser.
        </p>
        <h2>Take it with you, or delete it</h2>
        <p>
          Settings, Your data has an export of your log. It also has a button that deletes your account. That removes your log, posts and
          shared foods from the database at once and cannot be undone.
        </p>
      </main>
    </SiteFrame>
  )
}

export function CreditsPage({ known }: { known: boolean }) {
  return (
    <SiteFrame title="Credits · Vigro" known={known}>
      <main id="main" tabIndex={-1} className="site-paper">
        <h1>Credits</h1>
        <Credits />
      </main>
    </SiteFrame>
  )
}
