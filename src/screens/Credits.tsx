import { useEffect, useState } from 'react'
import type { AtlasManifest } from '../atlas/Viewer.tsx'

type Manifest = Pick<AtlasManifest, 'license' | 'redistribution' | 'sources' | 'modifications'>
function ModelCredits({ title, url, summary }: { title: string; url: string; summary: string }) {
  const [manifest, setManifest] = useState<Manifest | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    fetch(url)
      .then((r) => (r.ok ? (r.json() as Promise<Manifest>) : Promise.reject(new Error())))
      .then(setManifest)
      .catch(() => setFailed(true))
  }, [url])
  return (
    <>
      <h4>{title}</h4>
      {manifest ? (
        <>
          <p>
            Made from the sources below and shared under{' '}
            <a href={manifest.license.url} rel="noreferrer" target="_blank">
              {manifest.license.name}
            </a>
            . {manifest.redistribution}
          </p>
          <ul className="rows">
            {manifest.sources.map((s) => (
              <li key={s.name}>
                <div className="row">
                  <span className="grow">
                    {s.url ? (
                      <a href={s.url} rel="noreferrer" target="_blank">
                        {s.name}
                      </a>
                    ) : (
                      s.name
                    )}
                    <span className="block small">{s.author}</span>
                    <span className="muted small block">
                      {s.license}
                      {s.version && `, version ${s.version.slice(0, 10)}`}
                      {s.note && `. ${s.note}`}
                    </span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <details>
            <summary>What was changed</summary>
            <ul className="bullets">
              {manifest.modifications.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </details>
        </>
      ) : (
        <p>{failed ? `These credits need a connection the first time. ${summary}` : 'Loading credits'}</p>
      )}
    </>
  )
}

/** Where everything in the app comes from. Settings and the website both show it. */
export function Credits() {
  return (
    <>
      <ModelCredits
        title="Muscle atlas"
        url="/atlas/manifest.json"
        summary="The model is adapted from Z-Anatomy and BodyParts3D under CC BY-SA 4.0."
      />
      <p className="muted small">The atlas is for learning and is not medical advice. It has not been reviewed by a clinician.</p>
      <ModelCredits
        title="Person and demonstrations"
        url="/coach/manifest.json"
        summary="The person is made from MakeHuman data under CC0, with muscle relief adapted from Z-Anatomy under CC BY-SA 4.0."
      />
      <ModelCredits
        title="Food"
        url="/art/food/manifest.json"
        summary="Food values come from the USDA through TempoLife under CC BY 4.0. The food pictures are Microsoft Fluent Emoji under the MIT License."
      />
      <p>
        Packaged foods come from{' '}
        <a href="https://openfoodfacts.org" target="_blank" rel="noreferrer">
          Open Food Facts
        </a>
        , made by its contributors, under the{' '}
        <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer">
          Open Database License
        </a>
        . Our copy is at <a href="/food/more.json">/food/more.json</a> under the same license. Home cooking is worked out from usual
        recipes, so it is an estimate.
      </p>
      <h4>Reactions</h4>
      <p>The reaction pictures are Microsoft Fluent Emoji under the MIT License.</p>
      <p>Videos are edited with Mediabunny under the Mozilla Public License 2.0. Its sound encoder is built from FFmpeg.</p>
      <h4>Type</h4>
      <p>Figtree by Erik Kennedy and Anton by Vernon Adams, under the SIL Open Font License 1.1.</p>
      <h4>Pictures</h4>
      <p>
        The exercise and muscle pictures are renders of the two models above and share their CC BY-SA 4.0 license. The lifter on the cover
        is an AI-generated picture. It does not show how to do an exercise.
      </p>
    </>
  )
}
