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
- Replaced the grouped cursor overlay with 24 individual cursors, one inside each principle, service card, technology group, approach card, process step, and CTA panel. Each cursor moves through its own block as the text is revealed in stepped, typewriter-like motion on scroll.
- The cursors and text remain visible without animation for users who prefer reduced motion; scroll-driven effects require browser support.
- Increased the hero-strip item labels and number size for better legibility.

## Before publishing

- Replace `YOURDOMAIN.com` in the canonical URL, Open Graph URL, and contact email with the real domain and email address.
- Connect the contact form action to a working backend or form service before accepting submissions.
- Review the final site in desktop and mobile browsers after the real domain and contact details are supplied.

## Files

- `index.html` — page structure and content.
- `styles.css` — design tokens, component styles, responsive rules, and CSS-only interactions.
- `PROGRESS.md` — this progress and handoff log.
