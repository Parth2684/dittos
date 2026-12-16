# DITTOS website progress

## Current state

- Completed the single-page website in `index.html` and `styles.css` using semantic HTML and hand-written CSS only.
- Added the requested navigation, hero schematic, introduction, five service cards, grouped technology stack, engineering approach, five-step process, CTA, contact form, and footer.
- Added responsive layouts, a CSS-only mobile menu, keyboard focus styles, skip link, reduced-motion support, and SEO/Open Graph metadata.
- The contact form is prepared for a future `POST /api/contact` backend. The static site does not process submissions; the page says so and provides the email fallback.
- Fixed the introduction principles so their existing card divider and hover styles apply.
- Added retrieval-augmented generation (RAG) to AI service capabilities and the AI technology grouping.
- Expanded the technology groups with GCP, SQLite, pgvector, Valkey, Weaviate, GPUI, Axum, and Express.
- Corrected the top-right and bottom-right SVG frame corners, and added a staggered corner-draw animation with pulsing connection ports. All motion remains disabled by the existing reduced-motion rule.
- Rewrote `swarm-rebuild.js` as a clean swarm-rebuild animation: 16 tag-free white-outlined SVG cursors swoop in from staggered top/right entry points, bank along real cubic-bezier velocity tangents, trace perimeters on wide/tall boxes (`top-left → top-right → bottom-right` over `320–860 ms`) while collaborator cursors overlap typing inside (`64 chars/sec`, `980–2250 ms` per-unit cap), and assemble the page from navbar (`.brand`, `.primary-nav`, `.menu-open`) through hero (`svg.schematic` nodes/flows/ports/terminal + `figcaption`), all sections (`.caps` / stack chips with ghost outlines), and footer (`.footer-grid`, `.footer-statement`, `.footer-bottom`) alongside faint Figma edge tick rulers, with nothing pre-rendered. On reload without a `#hash`, scroll resets to `0` (`history.scrollRestoration = "manual"`) so the animation always begins from the navbar; unassigned cursors weave onto real upcoming DOM targets without forming circular clusters; up to 6 units build in parallel while smooth overlapping auto-scroll glides down section by section; manual wheel/touch pauses auto-scroll; and cursors sweep out together on completion.
- Click safety: one `.swarm-layer` (`position: absolute; z-index: 105`, below `#site-menu` at `110`) with `pointer-events: none` on the layer and all children so header/CTA/form controls stay clickable at all times; content is hidden with `opacity` and `clip-path` only; no scroll lock, no `preventDefault`, no capture listeners. A 7 s watchdog per unit means nothing can stay half-built. Anchor clicks, `Tab` key, hidden tab, and `pagehide` resolve everything instantly.
- Fallbacks: reduced motion or missing APIs show everything immediately; a head failsafe removes `has-build-anim` if the script never starts.
- Fixed from the previous version: skeletons stuck on the hero headline, idle cursors parked forever, nav hidden until built, scroll killing the whole animation, and skeletons drifting when scrolling mid-build (now page-anchored).
- Increased the hero-strip item labels and number size for better legibility.

## Before publishing

- Replace `YOURDOMAIN.com` in the canonical URL, Open Graph URL, and contact email with the real domain and email address.
- Connect the contact form action to a working backend or form service before accepting submissions.
- Review the final site in desktop and mobile browsers after the real domain and contact details are supplied.

## Files

- `index.html` — page structure, content, and early `.has-build-anim` feature check.
- `swarm-rebuild.js` — `IntersectionObserver` swarm orchestration, line/box measurement, WAAPI cursor/reveal animations, and hero schematic flow/port pulse.
- `styles.css` — design tokens, component styles, responsive rules, and CSS-only interactions.
- `PROGRESS.md` — this progress and handoff log.
