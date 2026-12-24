# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Cricket fans in India following a match on their phone, often one-handed, on mobile data that drops, in daylight or late at night. They glance often and leave the page open for a whole match.

## Product Purpose

A real-time match centre a fan keeps open through a match: the score within a second, no ball missed after losing signal, and later predictions, chat and AI answers around it.

## Positioning

A fan who loses their connection gets every missed ball back, in order. Numbers always come from stored balls, never from AI.

## Operating Context

One live match, `demo`, bowled by our own simulator every 2.5 seconds between two fictional teams. A new match starts seconds after one ends.

## Capabilities and Constraints

- Works from 360 px wide. The score stays visible while the fan uses any section.
- Loading, empty and error states everywhere, and a visible connection state.
- Predictions, chat, commentary and Ask are not built yet. Never show a control for something that does not work.
- Overs use cricket notation. Requirements: [docs/PRD.md](../../docs/PRD.md).

## Brand Commitments

- Name: Krikbuzz Live. The wordmark is KRIKBUZZ, set in Syne.
- The owner supplied the design, "Chalk & Cobalt Matchday", as a Stitch prototype on 2026-12-24. It replaces the earlier petrol and marigold look. Its colours, type and layout are fixed; see [DESIGN.md](DESIGN.md).
- Do not copy the branding of Cricbuzz or ESPNcricinfo.

## Evidence on Hand

Teams and players are fictional. There are no photos, crests or user numbers; do not invent any.

## Product Principles

1. The score comes first.
2. Familiar beats clever.
3. Say plainly when something is late, missing or broken.

## Accessibility & Inclusion

WCAG AA contrast, full keyboard use, visible focus, reduced motion. Screen readers hear wickets, boundaries and over summaries, not every ball.
