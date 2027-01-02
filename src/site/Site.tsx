import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { signInProblem, signInUrl } from '../lib/api.ts'
import { PRICE, TRIAL_DAYS } from '../lib/plus.ts'
import { Agree, GoogleButton } from '../screens/Auth.tsx'
import { Icon } from '../ui/Icon.tsx'
import { FoodDemo } from './FoodDemo.tsx'
import { GetApp } from './GetApp.tsx'
import { LogDemo } from './LogDemo.tsx'
import { MusicDemo } from './MusicDemo.tsx'
import { MuscleDemo } from './MuscleDemo.tsx'
import { PlanFinder } from './PlanFinder.tsx'
import '../styles/site.css'

const PLACES = [
  ['log', 'Workout log'],
  ['music', 'Music'],
  ['food', 'Food'],
  ['plans', 'Plans'],
  ['app', 'Get the app'],
  ['questions', 'Questions'],
] as const

/** Top and bottom of every public page. Someone who is signed in gets a way back to the log instead of a sign-in. */
export function SiteFrame({ title, known, children }: { title: string; known: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    document.title = title
  }, [title])
  useEffect(() => {
    if (!open) return
    const close = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      toggle.current?.focus()
    }
    addEventListener('keydown', close)
    return () => removeEventListener('keydown', close)
  }, [open])
  const home = known ? '/about' : '/'
  return (
    <div className="site">
      <a className="btn skip" href="#main">
        Skip to content
      </a>
      <header className="site-top">
        <Link to={home} className="site-logo" onClick={() => scrollTo(0, 0)}>
          <img src="/vigro/vigro-dark.svg" width="134" height="26" alt="Vigro home" />
        </Link>
        <nav aria-label="Website" id="site-menu" className={open ? 'open' : undefined}>
          {PLACES.map(([id, name]) => (
            <a key={id} href={`${home}#${id}`} onClick={() => setOpen(false)}>
              {name}
            </a>
          ))}
        </nav>
        {known ? (
          <Link className="btn primary" to="/">
            Open my log
          </Link>
        ) : (
          <a className="btn" href={signInUrl()}>
            Sign in
          </a>
        )}
        <button
          type="button"
          ref={toggle}
          className="btn icon site-toggle"
          aria-expanded={open}
          aria-controls="site-menu"
          aria-label="Menu"
          onClick={() => setOpen(!open)}
        >
          <Icon name={open ? 'cross' : 'menu'} />
        </button>
      </header>
      {children}
      <footer className="site-foot">
        <img src="/vigro/vigro-dark.svg" width="134" height="26" alt="Vigro" />
        <nav aria-label="More">
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
          <Link to="/credits">Credits</Link>
        </nav>
        <p>Vigro is for learning and logging. It is not medical advice.</p>
      </footer>
    </div>
  )
}

const QUESTIONS: [string, string][] = [
  [
    'What does it cost?',
    `The workout log, exercise demos, starter plans, food log and your history are free. Vigro Plus adds the deep muscles, suggested weights, food targets and more. It will cost ${PRICE} a month. You can try it for ${TRIAL_DAYS} days without a card. Subscribing is not open yet, so nothing is charged. Neither plan has ads.`,
  ],
  [
    'I have never been to a gym. Can I use it?',
    'Yes. Answer a few questions and Vigro puts the plans that fit you first. Every exercise has a moving person who shows it, the steps in plain words and the usual mistakes.',
  ],
  [
    'Does it work without signal?',
    'Yes. The first visit needs a connection. After that you can log sets and food offline, and Vigro syncs when you are back.',
  ],
  [
    'Is it an app or a website?',
    'Both. Your log opens in the browser on any phone or computer. Add it to your home screen and it opens like any other app.',
  ],
  ['Can I use pounds?', 'Yes. Switch between kilograms and pounds at any time. The numbers you typed are kept as they are.'],
  [
    'Who can see my workouts?',
    'Only you. Other people see something only when you post it in Clips or share a food, and never your email address.',
  ],
  ['Can I leave with my data?', 'Yes. Settings has a full export, and deleting your account deletes your log from our database.'],
]

export function Site({ known }: { known: boolean }) {
  return (
    <SiteFrame title="Vigro, a workout log with a 3D coach" known={known}>
      <main id="main" tabIndex={-1}>
        <section className="site-hero" aria-labelledby="site-title">
          <div className="site-pitch">
            <h1 id="site-title">
              <span>Pick a muscle.</span> <span>Learn the lift.</span> <span>Log the set.</span>
            </h1>
            <p>Vigro shows you how to train each muscle, plans your week and keeps count of every set. Free, with no ads.</p>
            {signInProblem && (
              <p className="note alert" role="alert">
                {signInProblem}
              </p>
            )}
            {known ? (
              <Link className="btn primary big" to="/">
                Open my log
              </Link>
            ) : (
              <>
                <GoogleButton />
                <Agree />
              </>
            )}
          </div>
          <MuscleDemo />
        </section>

        <section className="site-part site-log" id="log" aria-labelledby="log-title">
          <div>
            <h2 id="log-title">Lift. Tap. Rest.</h2>
            <p>
              Your last weights are already filled in. Tap the tick when a set is done and the rest clock starts by itself. If your phone
              locks, the clock keeps going.
            </p>
            <p>This is a working copy. Log these three sets.</p>
          </div>
          <LogDemo known={known} />
        </section>

        <section className="site-part site-music" id="music" aria-labelledby="music-title">
          <div>
            <h2 id="music-title">Your gym playlist, next to your sets</h2>
            <p>Keep one Spotify link in Vigro and your music sits on the workout screen, right above the next set.</p>
          </div>
          <MusicDemo />
        </section>

        <section className="site-part site-food" id="food" aria-labelledby="food-title">
          <div>
            <h2 id="food-title">It knows sinigang.</h2>
            <p>
              Search 12,134 foods: home cooking, street food, sari-sari store snacks and fast food. Tagalog works too. Build a plate and see
              what is in it.
            </p>
          </div>
          <FoodDemo />
        </section>

        <section className="site-part" id="plans" aria-labelledby="plans-title">
          <h2 id="plans-title">Your week, planned</h2>
          <PlanFinder known={known} />
        </section>

        <section className="site-part site-app" id="app" aria-labelledby="app-title">
          <div>
            <h2 id="app-title">Take it to the gym</h2>
            <p>There is no store and no big download. Vigro installs from this page.</p>
          </div>
          <GetApp />
        </section>

        <section className="site-part site-questions" id="questions" aria-labelledby="questions-title">
          <h2 id="questions-title">Questions</h2>
          <div>
            {QUESTIONS.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="site-end" aria-labelledby="end-title">
          <div>
            <h2 id="end-title">The bar is waiting</h2>
            {known ? (
              <Link className="btn primary big" to="/">
                Open my log
              </Link>
            ) : (
              <a className="btn primary big" href={signInUrl()}>
                Start my log
              </a>
            )}
          </div>
        </section>
      </main>
    </SiteFrame>
  )
}
