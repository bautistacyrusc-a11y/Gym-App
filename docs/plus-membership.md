# Vigro Plus · Membership

Vigro Free includes unlimited logs, exercise demos, rest timers, history, food logging, three custom workouts, starter plans and the surface of the 3D atlas. Plus opens deeper layers, personalized starting weights, progression suggestions, workload comparisons, food targets and unlimited custom workouts. Both plans are ad-free.

## Review the experience locally

1. Run `npm ci`, `npm run build` and `npm start`. Visit [the local app](http://localhost:4173). The local identity provider accepts a test address such as `plus-review@example.com`.
2. On localhost, set the test cookie by running `document.cookie = 'plus=on; Path=/; SameSite=Lax'` in the browser console. Reload and open Settings → Your plan → See Vigro Plus. The cookie follows the existing local Plus test convention.
3. Compare plans, start the card-free trial and open Settings → Manage membership. The subscription preview is labeled **Local test · No real charges**. Choose **End test trial** to preview expiry without waiting 14 days. This changes the local preview only.
4. Open the Php 79 monthly checkout. Confirm the checkbox is initially unchecked. Select it, simulate subscription and reload while pending. The app must remain on Free until you simulate confirmation. You can also decline and retry.
5. Try renewal, payment failure and recovery. Cancel renewal and open Muscle workload before the paid period ends. It should still work. Choose **Simulate period end** to verify that the Free limits return, saved workouts remain available and a second trial is unavailable.
6. For a fresh walkthrough sign in with a different local test email. Remove the cookie using `document.cookie = 'plus=; Path=/; Max-Age=0'` and reload to test the app with Plus off.

## Boundaries

The deployed Worker continues to offer the original 14-day trial when Plus is enabled. It has no live checkout, card collection, payment processor or automatic renewal. Monthly billing here is a simulation. Neither clicking a browser button nor visiting a return URL grants paid access on the deployed Worker.

The simulation requires the test environment, local OAuth client, loopback hostname, existing Plus cookie, session, account and origin checks. State lives in an emulator-only table separate from real trials and sync. Each action checks a revision, so an outdated tab cannot replay confirmation or cancel a later period. The user can keep logging offline. Changing membership requires connectivity. The estimate uses UTC calendar months and clamps short months. Production dates must come from a verified provider.

There is no production migration or new secret. To roll back this change, revert the feature commit. The existing trial table stays intact.

## Next implementation for Claude

Continue from this branch. Preserve the local simulation and keep live checkout disabled. Build a separate provider adapter after the owner selects a provider and confirms recurring PHP support. Use a hosted test checkout with explicit price and renewal consent, account-bound customer IDs, authenticated server-side price lookup, verified webhook signatures, idempotent event handling, refund and dispute handling, cancellation confirmation and a reconciliation job. Never accept a paid state from browser input. Verify subscriptions on a second device, receipts, expiry, cancellation failures and retry behavior. Prepare the terms, privacy and billing support links for owner review before launch. Keep every Free feature available if the provider is offline.

Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run test:db` and `npm run test:e2e -- tests/e2e/plus.spec.ts`. The local database and browser tests use throwaway accounts.
