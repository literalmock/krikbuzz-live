---
name: Krikbuzz Live
description: A familiar cricket score app, cleaner and in its own colours.
colors:
  marigold: "#f6b221"
  marigold-hover: "#ffc342"
  marigold-active: "#e0a016"
  on-marigold: "#2a1c00"
  field: "light-dark(#0c4a57, #0a3a45)"
  on-field: "#ffffff"
  on-field-soft: "#bfdade"
  field-line: "rgb(255 255 255 / 0.18)"
  link: "light-dark(#0c4a57, #7fd0de)"
  focus: "light-dark(#0c4a57, #f6b221)"
  four: "#1d5fbf"
  four-tint: "light-dark(#edf4fd, #14253b)"
  six: "#6b3ab5"
  six-tint: "light-dark(#f4effc, #251b38)"
  wicket: "#c0262d"
  wicket-ink: "light-dark(#a81e25, #ff9c98)"
  wicket-tint: "light-dark(#fdeeed, #331a1c)"
  live-dot: "#5fe09a"
  ground: "light-dark(#eef4f4, #0d1719)"
  surface: "light-dark(#ffffff, #132124)"
  ink: "light-dark(#10262b, #e6eff0)"
  ink-soft: "light-dark(#4a6066, #a3b8bc)"
  line: "light-dark(#d3dfe0, #27393d)"
  input-border: "light-dark(#71878c, #6d8489)"
typography:
  display:
    fontFamily: "Archivo Variable, system-ui, sans-serif"
    fontSize: "4rem"
    fontWeight: 800
    lineHeight: 1.05
    letterSpacing: "-0.03em"
    fontFeature: "tnum"
  headline:
    fontFamily: "Archivo Variable, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.25
  title:
    fontFamily: "Archivo Variable, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 600
    lineHeight: 1.45
  body:
    fontFamily: "Archivo Variable, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Archivo Variable, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.45
rounded:
  skeleton: "0.25rem"
  control: "0.5rem"
  marker: "1rem"
spacing:
  xs: "0.375rem"
  sm: "0.5rem"
  md: "0.625rem"
  lg: "0.75rem"
  xl: "1rem"
  2xl: "1.25rem"
  3xl: "1.5rem"
components:
  button-main:
    backgroundColor: "{colors.marigold}"
    textColor: "{colors.on-marigold}"
    rounded: "{rounded.control}"
    padding: "0 1.25rem"
    height: "2.75rem"
  button-main-hover:
    backgroundColor: "{colors.marigold-hover}"
  button-main-active:
    backgroundColor: "{colors.marigold-active}"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.link}"
    rounded: "{rounded.control}"
    padding: "0 1.25rem"
    height: "2.75rem"
  button-quiet-active:
    backgroundColor: "{colors.ground}"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 0.75rem"
    height: "2.875rem"
  form-error:
    backgroundColor: "{colors.wicket-tint}"
    textColor: "{colors.wicket-ink}"
    rounded: "{rounded.control}"
    padding: "0.625rem 0.75rem"
  tab:
    textColor: "{colors.ink-soft}"
    padding: "0 1rem"
    height: "3rem"
  tab-selected:
    textColor: "{colors.link}"
  score-field:
    backgroundColor: "{colors.field}"
    textColor: "{colors.on-field}"
    padding: "0.875rem 1rem 1rem"
  score-pinned:
    backgroundColor: "{colors.field}"
    textColor: "{colors.on-field}"
    height: "3rem"
  section:
    backgroundColor: "{colors.surface}"
    padding: "1rem"
  over-heading:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    padding: "0.5rem 1rem"
  marker:
    typography: "{typography.label}"
    rounded: "{rounded.marker}"
    padding: "0 0.3125rem"
    height: "1.875rem"
  marker-four:
    backgroundColor: "{colors.four}"
    textColor: "#ffffff"
  marker-six:
    backgroundColor: "{colors.six}"
    textColor: "#ffffff"
  marker-wicket:
    backgroundColor: "{colors.wicket}"
    textColor: "#ffffff"
---

# Design System: Krikbuzz Live

## Overview

**Creative North Star: "The Familiar Score App"**

A fan should know how to use this page before they read it. It is laid out like the cricket apps they already know, but cleaner and in its own colours. The score sits on a deep petrol field at the top. Everything below explains that score.

The page is dense but calm. Rows are short, rules are thin and there is no decoration. Strong colour appears only when it means something: the main action, a late connection, or a four, six or wicket.

Light and dark follow the device. The petrol field stays the same colour family in both, so the page always looks like itself.

**Key Characteristics:**
- One very large number: the batting side's total.
- A petrol score field above plain sections split by rules.
- One typeface, with tabular numerals for scores and figures.
- Round ball markers that carry text as well as colour.
- A connection state that is always written in words.

## Colors

Deep petrol and cool neutrals, with one warm marigold and three colours for big balls. Paired values are written as `light-dark(light, dark)`, as in the source.

### Primary
- **Marigold** (`marigold`): the main action, the ball in the logo, late connection text and text selection. It is also the focus outline on petrol, and everywhere in dark mode. Text on it is always the dark brown `on-marigold`. It lightens on hover and darkens when pressed.

### Secondary
- **Petrol Field** (`field`): the top bar, the score and the pinned score. Main text on it is white. Supporting text is Pale Petrol (`on-field-soft`). A faint white line (`field-line`) splits the bar from the score.
- **Link Petrol** (`link`): links, quiet buttons, the selected tab, the bat icon and form carets. In dark mode it turns light cyan so it stays readable.

### Tertiary
- **Boundary Blue** (`four`): the marker for a four. Its tint fills the feed row.
- **Six Violet** (`six`): the marker for a six. Its tint fills the feed row.
- **Wicket Red** (`wicket`): the marker for a wicket. The feed row uses `wicket-tint` with `wicket-ink` text. Form errors use the same tint and ink.
- **Live Green** (`live-dot`): only the filled dot beside "Live".

### Neutral
- **Cool Ground** (`ground`): the page behind the sections, and the heading band for each over.
- **Surface** (`surface`): sections, the tab bar and inputs.
- **Ink** (`ink`): main text.
- **Soft Ink** (`ink-soft`): column headings, ball numbers, how a batter got out, hints and unselected tabs.
- **Rule** (`line`): thin rules, plain marker outlines, quiet button borders and loading shapes.
- **Input Border** (`input-border`): form fields only. It is stronger than a rule so the field is easy to find.

### Named Rules
**The Marigold Means Now Rule.** Marigold fill marks the one main action in a view. Marigold text appears only on petrol, for a connection that is late. On white it is too pale to read.

**The Big Ball Rule.** Blue, violet and red fills belong to fours, sixes and wickets. All other balls stay plain.

**The Words First Rule.** Colour never carries meaning alone. A marker has a number or letter, and a connection state has a word.

## Typography

**Display Font:** Archivo Variable (with system-ui, sans-serif)
**Body Font:** Archivo Variable (with system-ui, sans-serif)

**Character:** One sturdy sans does every job. Size and weight make the order clear. The font is served with the app, and only its weight axis is used.

### Hierarchy
- **Display** (800, 4rem, 1.05): the batting side's total. It grows to 5rem from 60rem wide.
- **Headline** (700, 1.25rem, 1.25): section titles and the batting team. The pinned total uses this size at weight 800.
- **Title** (600, 1.0625rem, 1.45): the chase sentence. The wordmark, rates, overs and other side share this size at their own weights.
- **Body** (400, 0.9375rem, 1.45): tables, the feed and page text. Names and ball results use 600. Key figures use 750.
- **Label** (400, 0.8125rem, 1.45): column headings, rate names, the connection state, hints and "bowler to batter" lines. Markers use this size at 700.

### Named Rules
**The Steady Numbers Rule.** Scores, overs, rates, ball numbers and table figures use tabular numerals. They must not shift when a ball arrives.

**The One Giant Rule.** Only the live total uses the display size. Nothing else on the page competes with it.

**The Sentence Case Rule.** Labels and headings use sentence case. Only standard cricket short forms, such as SR, use capitals.

## Layout

The page is built for a phone first and works from 360px wide. Content is centred, up to 72rem wide, with 1rem side padding.

The order is fixed: top bar, score field, tabs, then sections. Below 60rem, tabs switch between Live and Scorecard. The account view replaces those sections and hides the tabs. The score stays above it.

From 60rem, the tabs go away. Live and Scorecard sit side by side in two equal columns, on one surface, with a single rule between them. The account view takes the Live column. Side padding grows to 1.5rem. The rates sit beside the total instead of across an empty field.

On a phone, sections run the full width with a 0.5rem gap of ground between them. Over headings and feed rows also run to the section's edges. Spacing is tight inside rows (0.375rem to 0.625rem) and looser around groups (0.75rem to 1.5rem).

Once the big score scrolls away, a 3rem bar pins the team, total and overs to the top. It also shows the chase, or the connection state when it is not live. The tabs stick directly below it.

Buttons, tabs, inputs and the top bar links are at least 2.75rem tall.

## Elevation & Depth

The system is flat. No surface has a shadow at rest. Depth comes from the petrol field, the ground and surface tones, and thin rules. The pinned score and tabs stay on top with solid backgrounds.

### Shadow Vocabulary
- **Ball landing** (`box-shadow: 0 6px 16px rgb(0 0 0 / 0.35)`): the first frame of a new marker's arrival. It fades to nothing in 450ms.

### Named Rules
**The Rules Not Cards Rule.** Sections are split by thin rules or a strip of ground. They are not floating boxes with shadows or rounded corners.

## Shapes

Sections, tables, tabs and bars have square edges. Buttons, inputs and error messages have gently rounded corners (0.5rem). Loading shapes are rounded a little (0.25rem).

Ball markers are the one round form. They are 1.875rem circles that stretch into a pill for longer text, such as "2wd". A dashed outline marks an extra.

Rules are 1px. Buttons, inputs and markers have 1.5px outlines. The selected tab has a 3px bar below it.

There are two drawn icons: the marigold ball in the logo, and a small bat for the batter on strike. Both are flat inline SVG.

## Components

### Buttons
Plain and easy to press.
- **Shape:** gently rounded (0.5rem), at least 2.75rem tall, with 1.25rem side padding and 650 weight text.
- **Main:** marigold with dark brown text. Used for Log in, Create account, Back to the match when logged in, and Try now.
- **Quiet:** link-coloured text with a thin outline. The outline takes the text colour on hover. The ground colour fills it when pressed.
- **Text link:** underlined, link-coloured and 650 weight. Used to switch between logging in and signing up.
- **Focus:** a 3px outline with a 2px gap. It is petrol on light surfaces, and marigold on petrol or in dark mode.
- **Disabled:** 65% opacity. The label says what is happening, such as "Loading…" or "One moment…".

### Cards / Containers
There are no cards. A section is a full-width surface with 1rem padding and a rule at its edge. It has no radius and no shadow.

### Inputs / Fields
- **Style:** a 1.5px input border on the surface colour, with 0.5rem corners and at least 2.875rem tall. Text is 1rem, so iPhones do not zoom in. The label sits above at 600 weight.
- **Password:** a Show or Hide text button sits inside the right edge.
- **Hint:** a small soft line below the field.
- **Focus:** the shared 3px outline, with no gap.
- **Error:** one message above the submit button, in wicket ink on wicket tint.

### Navigation
- **Top bar:** at least 3.25rem tall, on petrol. The logo and connection state sit on the left. "Log in" or the fan's name sits on the right, underlined.
- **Tabs:** equal widths and 3rem tall. Unselected tabs are soft and darken on hover. The selected tab uses the link colour and a 3px bar. Arrow keys, Home and End move between them.

### Connection State
One word or short phrase beside the logo, with a small dot. "Live" has a filled green dot. "Connecting" has a pale hollow dot. "Reconnecting" and "Catching up" turn marigold with a hollow dot. The pinned score shows the same words when the feed is not live.

### Score Field
The other side and its score come first, in pale petrol. The batting team, total and overs follow. Rates sit to the right on wider phones and wrap below when space is short. One sentence says how the match stands, such as "Need 112 runs from 63 balls". This over's markers finish the field.

### Ball Markers
A round marker with a short text: a number, W, or a short form such as wd. Fours, sixes and wickets are filled, with white text. Other balls are outlined. On petrol, every outline is white at 45%. A new marker shrinks into place in 450ms.

### Ball by Ball
Newest ball first, grouped by over. Each over has a band in the ground colour with its runs and the score. Each row shows the ball number, the marker, what happened, and who bowled to whom. Fours, sixes and wickets tint the whole row. A new row slides in over 400ms.

### Figures Table
Names on the left, numbers on the right, with a thin rule above each row. Names are 600 weight. Runs and wickets are 750. A small bat marks the batter on strike. In the scorecard, the way a batter got out sits below the name.

### Loading Shapes
Plain blocks show where rows or the score will be. They fade slowly in and out (1.4s). On petrol they are white at 20%.

## Do's and Don'ts

### Do:
- **Do** keep the score in view in every section, first large, then pinned.
- **Do** use tabular numerals for every score, rate and table figure.
- **Do** say it in words when the feed is connecting, reconnecting or catching up.
- **Do** define every surface and text colour for both light and dark, using `light-dark()`.
- **Do** keep controls at least 2.75rem tall.
- **Do** use the shared easing, `cubic-bezier(0.16, 1, 0.3, 1)`, for things that arrive. Turn all motion off when the fan asks for reduced motion.

### Don't:
- **Don't** put sections in floating cards. Split them with rules.
- **Don't** use the four, six or wicket fills for decoration.
- **Don't** put marigold text on a light surface.
- **Don't** rely on colour alone to show what happened.
- **Don't** copy the branding of Cricbuzz or ESPNcricinfo. The layout is familiar, and the colours are ours.
