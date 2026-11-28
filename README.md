# BAHR Coffee House

Cinematic Arabic/English coffee-house website with Supabase order and reservation API.

## Highlights
- BAHR FLOW™ signature motion system with scroll reveals, staggered cards, soft hero depth, and reduced-motion support.
- Simple reservation follow-up: one tap to view the latest reservation in the same browser session, with reference + phone fallback on another device.
- Local, bundled product photography under `public/images`.
- Vercel static deployment via `vercel.json`.

See `DEPLOY_AR.md` for deployment instructions.

## BAHR Cart Engine update

- Persistent cart storage (`bahr:cart:v2`) with stale-item cleanup after menu load.
- Delegated add / increment / decrement / remove handlers to avoid lost listeners after re-render.
- RTL-aware drawer animation, line totals, empty state, order summary, and disabled empty checkout.
- Order submission still validates product slugs and variant keys server-side and only clears the cart after a successful API response.
- The client sends `grinders-<source id>` slugs and `s/m/l` variant keys, matching the Supabase seed/API contract.


## BAHR CART + MOTION + ADMIN update
- Checkout now derives product slugs from the menu's canonical `sourceId`, normalizes size keys to `s/m/l`, and validates the outgoing payload before submission.
- Public API returns a specific validation reason for an invalid product identifier, size, or quantity instead of the generic `Invalid order item`.
- BAHR FLOW now includes a persistent scroll progress line, scroll-linked parallax through all page sections, and ambient movement that continues beyond the hero.
- Added a complete `/admin` entry page and responsive admin stylesheet.
- Orders are grouped into tabs: new, confirmed/preparing, ready/delivery, completed, and cancelled.
