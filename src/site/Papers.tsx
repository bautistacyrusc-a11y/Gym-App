import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Credits } from '../screens/Credits.tsx'
import { PRICE, TRIAL_DAYS } from '../lib/plus.ts'
import { CONTACT, LEGAL_DATE } from './legal.ts'
import { SiteFrame } from './Site.tsx'

function Paper({ title, known, short, children }: { title: string; known: boolean; short: string[]; children: ReactNode }) {
  return (
    <SiteFrame title={`${title} · Vigro`} known={known}>
      <main id="main" tabIndex={-1} className="site-paper">
        <h1>{title}</h1>
        <p className="muted">In force since {LEGAL_DATE}</p>
        <section className="in-short" aria-labelledby="in-short">
          <h2 id="in-short">In short</h2>
          <ul className="bullets">
            {short.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </section>
        {children}
        <h2>Contact</h2>
        <p>
          Questions about your data, a problem or a post? Write to <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
        </p>
      </main>
    </SiteFrame>
  )
}

export function PrivacyPage({ known }: { known: boolean }) {
  return (
    <Paper
      title="Privacy policy"
      known={known}
      short={[
        'Your workouts, food and body measurements are only shown to you.',
        'Vigro does not sell your data and has no ads.',
        'You can save a copy or delete everything in Settings, at any time.',
      ]}
    >
      <h2>What Vigro keeps</h2>
      <ul className="bullets">
        <li>Your email address and an account number, which Google gives when you sign in. Vigro never sees your Google password.</li>
        <li>What you enter: your answers about yourself, workouts, food, body measurements, goals and settings.</li>
        <li>What you post in Clips, and the foods you share.</li>
        <li>An address for messages to your device, only if you turn notifications on.</li>
        <li>
          A 3D face, only if you scan your own. It is made and kept on your device. The camera pictures are used for that and then dropped.
          Neither is ever sent to us or anyone else, and nobody is recognised with it.
        </li>
        <li>When your free trial of Vigro Plus started and ends, if you start one.</li>
        <li>Short technical records of requests to our server. They help to find faults and disappear within days.</li>
      </ul>
      <h2>Why</h2>
      <p>
        To show you your own log on all your devices, to work out plans, targets and records, to send the messages you asked for, and to
        keep Vigro safe and working. Nothing else. Body measurements, food and training can say something about your health, so Vigro keeps
        them only because you choose to enter them. Everything about your body is optional.
      </p>
      <h2>Where it is</h2>
      <p>
        Your log is in a database at Cloudflare, the company that runs our server. Its computers may be in another country than yours. A
        copy is on each device where you are signed in, so the app works offline. Signing out removes the copy from that device.
      </p>
      <h2>Who can see it</h2>
      <ul className="bullets">
        <li>Your workouts, food log and measurements are only shown to you.</li>
        <li>The person who runs Vigro can reach the database to keep it working.</li>
        <li>A Clips post shows the name you chose there, never your email address. A shared workout leaves out the weights.</li>
        <li>Place information is taken out of pictures and videos before they are saved.</li>
        <li>A shared food shows its name and numbers, never who added it.</li>
        <li>There are no advertisements, and no programs that follow you across other sites.</li>
      </ul>
      <h2>Other companies</h2>
      <ul className="bullets">
        <li>Google confirms who you are when you sign in.</li>
        <li>Cloudflare runs the server and the database.</li>
        <li>Spotify shows its player if you add a Spotify link. Your device then talks to Spotify, under Spotify’s own policy.</li>
        <li>
          Apple, Google, Microsoft or Mozilla carries a notification to your device if you turn them on. The text is locked, so they cannot
          read it.
        </li>
      </ul>
      <h2>Cookies</h2>
      <p>One cookie keeps you signed in for up to 90 days. Another lasts ten minutes while you sign in with Google.</p>
      <h2>How long it stays</h2>
      <p>
        Your log stays until you delete it or your account. Deleting your account removes your log, posts and shared foods from the database
        at once, and nobody can undo that for you. Safety copies of the database at Cloudflare can hold them for up to 30 more days. Your 3D
        face goes when you delete it under My 3D body, sign out or delete your account.
      </p>
      <h2>Your rights</h2>
      <p>
        You can see, correct, copy and delete your data, and stop sharing any of it. Most of this is in the app: change what you entered
        where you entered it, and find a copy and the delete button in Settings, Your data. Turning a notification off ends it at once. In
        the Philippines these rights come from the Data Privacy Act of 2012, and you can complain to the National Privacy Commission. Other
        countries have similar laws.
      </p>
      <h2>Children</h2>
      <p>Vigro is not for children under 13. If you are under 18, ask a parent or guardian first.</p>
      <h2>Changes</h2>
      <p>When this page changes, the date at the top changes too. You will read about big changes in the app.</p>
    </Paper>
  )
}

export function TermsPage({ known }: { known: boolean }) {
  return (
    <Paper
      title="Terms of use"
      known={known}
      short={[
        'Vigro helps you log and learn. It is not a doctor or a trainer standing next to you.',
        'What you enter and post stays yours.',
        'Be kind in Clips. Posts that break the rules can be removed.',
      ]}
    >
      <p>By using Vigro you agree to these terms. If you do not agree, please do not use it.</p>
      <h2>Who can use it</h2>
      <p>
        You must be 13 or older. Under 18 you need the permission of a parent or guardian. You sign in with your own Google account. Keep it
        safe, because whoever can open it can open your log.
      </p>
      <h2>Your health comes first</h2>
      <ul className="bullets">
        <li>Plans, weights, calories and every other number in Vigro are general guidance and estimates. They are not medical advice.</li>
        <li>Talk to a doctor before you start if you are pregnant, injured, ill, take medicine or have not exercised for long.</li>
        <li>
          Talk to a doctor or dietitian before you follow a calorie target if you have diabetes, are pregnant, or have or had an eating
          disorder.
        </li>
        <li>Stop when something hurts or you feel dizzy. With chest pain or trouble breathing, get emergency help.</li>
        <li>Your 3D body is a drawing from your numbers. It does not predict how you will look and is no measure of your health.</li>
        <li>Lift only what you can control, and use safety bars or a partner for heavy lifts.</li>
      </ul>
      <h2>What is yours</h2>
      <p>
        Your log and your posts belong to you. By posting in Clips or sharing a food you let Vigro store it and show it to other people in
        Vigro. That ends when you delete it. Post only what you made yourself or may use, and only people who agreed to be shown. Scan only
        your own face.
      </p>
      <h2>Rules for Clips</h2>
      <ul className="bullets">
        <li>No nudity, hate, threats, bullying or spam.</li>
        <li>No steroids or other drugs, and no dangerous dares.</li>
        <li>No private information about other people.</li>
        <li>Anyone can report a post or block a person. A post that several people report is hidden.</li>
        <li>Posts can be removed, and people who keep breaking the rules can lose their place in Clips.</li>
      </ul>
      <h2>Free and Plus</h2>
      <p>
        Vigro Free costs nothing. Vigro Plus can be tried for {TRIAL_DAYS} days without a card. After that you are on Free again and keep
        your whole log. The planned price is {PRICE} a month. Paying is not possible yet, so nothing is charged. These terms will explain
        paying, renewing, cancelling and refunds before anyone can subscribe.
      </p>
      <h2>Fair use</h2>
      <p>Do not break into Vigro, overload it, copy its content in bulk or use another person’s account.</p>
      <h2>When something goes wrong</h2>
      <p>
        Vigro is still being built. It can have faults or be offline, and features can change. Save a copy of your log now and then in
        Settings, Your data. As far as the law allows, Vigro is not responsible for injuries, lost data or other harm from using it. Rights
        that the law gives you and that cannot be taken away stay as they are.
      </p>
      <h2>Ending</h2>
      <p>You can stop at any time and delete your account in Settings. An account that seriously breaks these terms can be closed.</p>
      <h2>Changes and law</h2>
      <p>
        When these terms change, the date at the top changes too, and the app tells you about big changes. The law of the Philippines
        applies, together with the consumer rights of the country you live in. How Vigro handles your data is in the{' '}
        <Link to="/privacy">privacy policy</Link>.
      </p>
    </Paper>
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
