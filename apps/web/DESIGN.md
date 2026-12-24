---
name: "Chalk & Cobalt Matchday"
description: "An airy, minimal, high-contrast match centre: chalk surfaces, electric cobalt actions, amber boundaries and steady tabular figures."
colors:
  primary: "light-dark(#0037b0, #b7c4ff)"
  on-primary: "light-dark(#ffffff, #002682)"
  primary-strong: "#1d4ed8"
  on-primary-strong: "#ffffff"
  amber: "light-dark(#ffeede, #653e00)"
  on-amber: "light-dark(#653e00, #ffeede)"
  error: "light-dark(#ba1a1a, #ffb4ab)"
  on-error: "light-dark(#ffffff, #690005)"
  error-soft: "light-dark(#ffdad6, #93000a)"
  on-error-soft: "light-dark(#93000a, #ffdad6)"
  live: "#0f766e"
  on-live: "#ffffff"
  surface: "light-dark(#faf8ff, #11131b)"
  card: "light-dark(#ffffff, #0c0e16)"
  inset: "light-dark(#f3f2fe, #1a1b23)"
  raised: "light-dark(#e2e1ed, #33343d)"
  ink: "light-dark(#1a1b23, #e2e1ed)"
  ink-soft: "light-dark(#434655, #c4c5d7)"
  outline: "light-dark(#747686, #8e90a0)"
  line: "light-dark(#c4c5d7, #434655)"
typography:
  display:
    fontFamily: "JetBrains Mono Variable, ui-monospace, monospace"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.125
    letterSpacing: "-0.75px"
    fontFeature: "tnum"
  display-wide:
    fontFamily: "JetBrains Mono Variable, ui-monospace, monospace"
    fontSize: "2.75rem"
    fontWeight: 700
    lineHeight: 1.09
    letterSpacing: "-1px"
    fontFeature: "tnum"
  headline:
    fontFamily: "Syne Variable, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-0.2px"
  title:
    fontFamily: "Plus Jakarta Sans Variable, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 700
    lineHeight: 1.375
  body:
    fontFamily: "Plus Jakarta Sans Variable, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.467
  body-sm:
    fontFamily: "Plus Jakarta Sans Variable, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.385
  input:
    fontFamily: "Plus Jakarta Sans Variable, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.375
  label:
    fontFamily: "Plus Jakarta Sans Variable, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.286
    letterSpacing: "0.1px"
  label-sm:
    fontFamily: "Plus Jakarta Sans Variable, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.333
    letterSpacing: "0.2px"
  mono-lg:
    fontFamily: "JetBrains Mono Variable, ui-monospace, monospace"
    fontSize: "1rem"
    fontWeight: 700
    lineHeight: 1.25
  mono-sm:
    fontFamily: "JetBrains Mono Variable, ui-monospace, monospace"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.333
    letterSpacing: "0"
    fontFeature: "tnum"
rounded:
  sm: "0.25rem"
  default: "0.5rem"
  md: "0.75rem"
  lg: "1rem"
  marker: "1.125rem"
spacing:
  gutter-xs: "0.25rem"
  gutter-sm: "0.5rem"
  gutter-md: "0.75rem"
  gutter-lg: "1rem"
  gutter-xl: "1.25rem"
  section: "1.5rem"
components:
  button-main:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0.5rem 1rem"
    height: "2.75rem"
  button-main-hover:
    backgroundColor: "{colors.primary-strong}"
    textColor: "{colors.on-primary-strong}"
  button-quiet:
    backgroundColor: "{colors.card}"
    textColor: "{colors.primary}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0.5rem 1rem"
    height: "2.75rem"
  input:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    typography: "{typography.input}"
    rounded: "{rounded.md}"
    padding: "0 0.75rem"
    height: "2.75rem"
  form-error:
    backgroundColor: "{colors.error-soft}"
    textColor: "{colors.on-error-soft}"
    typography: "{typography.label}"
    rounded: "{rounded.default}"
    padding: "0.625rem 0.75rem"
  topbar:
    backgroundColor: "{colors.surface}"
    height: "3.25rem"
  tab:
    textColor: "{colors.ink-soft}"
    typography: "{typography.label}"
    height: "2.8125rem"
  tab-selected:
    textColor: "{colors.primary}"
  connection:
    backgroundColor: "{colors.amber}"
    textColor: "{colors.on-amber}"
    typography: "{typography.label-sm}"
    rounded: "{rounded.lg}"
    padding: "0.25rem 0.5rem"
  connection-live:
    backgroundColor: "{colors.live}"
    textColor: "{colors.on-live}"
  connection-connecting:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.ink-soft}"
  innings-badge:
    backgroundColor: "{colors.inset}"
    textColor: "{colors.primary}"
    typography: "{typography.label-sm}"
    rounded: "{rounded.default}"
    padding: "0.25rem 0.5rem"
  scoreboard:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.md}"
    padding: "1rem"
  scoreboard-wide:
    rounded: "{rounded.lg}"
    padding: "1.5rem"
  marker:
    backgroundColor: "{colors.inset}"
    textColor: "{colors.ink}"
    typography: "{typography.mono-sm}"
    rounded: "{rounded.marker}"
    size: "1.75rem"
  marker-dot:
    textColor: "{colors.ink-soft}"
  marker-boundary:
    backgroundColor: "{colors.amber}"
    textColor: "{colors.on-amber}"
  marker-wicket:
    backgroundColor: "{colors.error}"
    textColor: "{colors.on-error}"
  feed-card:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.md}"
    padding: "1rem"
  over-summary:
    backgroundColor: "{colors.inset}"
    typography: "{typography.label-sm}"
    rounded: "{rounded.md}"
    padding: "0.75rem 1rem"
---

# Design System: Chalk & Cobalt Matchday

## Overview

**Creative North Star: "Chalk & Cobalt Matchday"**

This is the design system for Krikbuzz Live, a cricket match centre that stays open for a whole T20 match without tiring the eye. It treats a live score with editorial calm. The total is large, the dividers are thin, and there is room to breathe.

Surfaces are flat and chalk white. Cards are white with a 1px outline. Cobalt marks what you can act on. Amber and crimson appear only when something happens. The look rejects cluttered, ad-heavy sports portals and dark neon betting dashboards.

The core principle is to keep it simple. The score is always anchored at the top. Everything else is one tap away and does not compete with it. Dark mode uses the same roles. It follows the device until the fan picks a theme with the button in the top bar.

**Key Characteristics:**
- Flat tonal surfaces with 1px hairline borders and no shadows.
- Syne for the wordmark and headings, Plus Jakarta Sans for text, JetBrains Mono for scores and figures.
- One accent for actions, and separate colours for boundaries, wickets and the live state.
- One column on a phone. Feed and scorecard side by side from 60rem.

### Motion

Motion is quick and restrained. Nothing loops for decoration.

- **State change:** text, fill and border colours on tabs and buttons change in 120ms with `ease-out`.
- **Arriving ball:** the newest marker and feed card enter in 200ms with `cubic-bezier(0.2, 0, 0, 1)`. They move down 0.5rem and fade in from 40% opacity.
- **Press:** a button scales to 0.98 at once.
- **Loading shapes:** they fade between full and 50% opacity, one second each way. This is the only loop.
- **Reduced motion:** all animations and transitions are off.

### Voice

- **Tone:** crisp, direct and factual. No filler and no marketing words.
- **Capitals:** sentence case for labels, tabs and commentary. Capitals are for the KRIKBUZZ wordmark, team codes (CHE), stat abbreviations (CRR, SR), and the short status words LIVE and OUT.
- **States:** every panel has a loading, empty and error state. An error says what is wrong and offers the next action. Example: "Can't reach the match", then "Try now".

## Colors

A cool chalk canvas with one deep blue, and warm colours saved for cricket moments. Each `light-dark()` pair gives the light value first, then the dark one.

### Primary
- **Electric Cobalt** (`primary`): main buttons, links, the selected tab, focus rings, the text cursor in fields and the innings badge text. In dark mode it becomes a pale blue.
- **Bright Cobalt** (`primary-strong`): the hover fill of a main button, with white text in both modes.

### Secondary
- **Boundary Amber** (`amber`, with `on-amber` text): four and six markers. It also marks a connection that is late: "Reconnecting" and "Catching up".

### Tertiary
- **Wicket Crimson** (`error`, with `on-error` text): the wicket marker and the word OUT.
- **Soft Crimson** (`error-soft`, with `on-error-soft` text): the box for a form error, or for earlier overs that did not load.
- **Pitch Teal** (`live`, with `on-live` text): the live badge. It is the same in both modes.

### Neutral
- **Chalk** (`surface`): the page, the top bar and the tab bar.
- **Card White** (`card`): the scoreboard, feed cards, tables, form fields and quiet buttons. In dark mode it is darker than the page.
- **Inset Lilac** (`inset`): plain ball markers, the innings badge, over summaries and the crease strip on wide screens.
- **Raised Grey** (`raised`): loading shapes and the "Connecting" badge.
- **Ink** (`ink`): main text.
- **Soft Ink** (`ink-soft`): supporting text, unselected tabs and less important figures.
- **Outline** (`outline`): form field borders and the dashed next-ball marker.
- **Hairline** (`line`): card borders and dividers.

### Named Rules
**The Cobalt Acts Rule.** Cobalt marks actions, the selected tab and focus. The innings badge is the one label that uses it.

**The Moment Colour Rule.** Amber means a boundary or a late connection. Crimson means a wicket or an error. Teal means live. Never use them as decoration.

**The Words First Rule.** Colour never carries meaning alone. Every marker and badge has text.

## Typography

**Display Font:** JetBrains Mono for the total (with ui-monospace)
**Headline Font:** Syne (with sans-serif)
**Body Font:** Plus Jakarta Sans (with system-ui)
**Label/Mono Font:** Plus Jakarta Sans for labels, JetBrains Mono for figures

**Character:** Syne is wide and unmistakable, so it is kept for a few headings. Plus Jakarta Sans stays easy to read at small sizes. JetBrains Mono keeps figures from shifting as they change.

All three are self-hosted variable fonts. Sizes are in rem, so they grow with the reader's text size.

### Hierarchy
- **Display** (700, 2rem, 1.125): the total on a phone. It grows to 2.75rem from 60rem.
- **Headline** (700, 1.25rem, 1.3): the wordmark, section titles, the account title and message titles. Letter spacing is -0.2px. The wordmark uses -0.025em. On wide screens it also sets the batting side.
- **Title** (700, 1rem, 1.375): the batting side on a phone and the heading of each feed card.
- **Body** (400, 0.9375rem, 1.467): commentary and messages.
- **Small Body** (400, 0.8125rem, 1.385): the batter not on strike, how a batter was out, and hints.
- **Input** (400, 1rem, 1.375): text in form fields. Smaller text makes iPhones zoom in.
- **Label** (600, 0.875rem, 0.1px): tabs, buttons, field labels, player names in tables and the match situation.
- **Small Label** (600, 0.75rem, 0.2px): badges, table headings, over labels and over summaries.
- **Large Mono** (700, 1rem, 1.25): overs beside the total, the innings score and the score in the top bar.
- **Small Mono** (600, 0.75rem, 1.333): run rates, ball markers, player figures and table cells. The key figure in a table row is 700.

### Named Rules
**The Steady Figures Rule.** Scores, overs, rates, player figures and ball markers use JetBrains Mono with tabular figures. Numbers inside a sentence or heading stay in Plus Jakarta Sans.

**The One Big Number Rule.** The total is the only display-size text on the page.

## Layout

The page is one column up to 60rem wide. It works from 360px. Content is centred and at most 40rem wide, with 1rem page margins.

From 60rem the content is at most 72rem wide, with 1.25rem margins. The scoreboard spans the full width. Below it, the feed takes seven parts and the scorecard five, with a 1.5rem gap. The tabs are gone because both sections show. The account panel takes the scorecard's place when it is open.

The top bar content is at most 80rem wide. Its side margins are 1rem on a phone and 1.5rem from 60rem.

Spacing follows a 4px and 8px rhythm: 0.25, 0.5, 0.75, 1, 1.25 and 1.5rem. Cards in a list are 0.75rem apart. Card padding is 1rem on a phone. From 60rem it is 1.25rem in feed cards and 1.5rem in the scoreboard.

The top bar stays at the top of the page. The tab bar sticks below it on a phone.

### Named Rules
**The Score Stays Rule.** When the scoreboard scrolls out of view, the top bar shows the score instead.

**The Thumb Rule.** Everything you can tap is at least 2.75rem (44px) high.

## Elevation & Depth

The system is flat. It has no shadows and no backdrop blur. Depth comes from stepping between surfaces (`surface`, `card`, `inset`) and from hairline borders. Sticky bars are solid, with a hairline edge.

### Named Rules
**The Hairline Rule.** Separate things with a 1px `line` border or a surface step. Never use a shadow.

## Shapes

Corners are soft but crisp.

- **Small** (0.25rem): loading lines that stand in for text.
- **Default** (0.5rem): the innings badge on a phone and the form error box.
- **Medium** (0.75rem): cards, buttons, form fields, over summaries and the crease strip.
- **Large** (1rem): the scoreboard on wide screens. Small badges use it too, which makes them pills.
- **Marker** (1.125rem): ball markers. They are circles for one character and stretch into pills for text such as "2nb".

Borders are 1px. A dashed border means the next ball, which has not been bowled. The selected tab has a 2px line below it.

The only icons in the interface are the sun and moon on the theme button, drawn as inline SVG with a 1.75px line. The app icon is a white cricket ball with cobalt seams on a cobalt square.

## Components

### Buttons
- **Shape:** gently rounded (0.75rem), at least 2.75rem high, with 0.5rem by 1rem padding.
- **Main:** cobalt fill. On hover it turns bright cobalt with white text.
- **Quiet:** card fill, cobalt text and a hairline border. On hover the border turns cobalt.
- **Text button:** underlined cobalt text with no fill. Used to switch between log in and sign up.
- **Pressed:** main and quiet buttons scale to 0.98.
- **Focus:** a 2px cobalt outline, 2px away from the edge.
- **Disabled:** 65% opacity. The label says what is happening, such as "One moment…".

### Badges
- **Innings badge:** cobalt text on inset. "2nd inn" on a phone and "2nd innings" on wide screens, where it becomes a pill.
- **Connection badge:** a pill with a 0.5rem dot. LIVE is teal with a filled dot. "Reconnecting" and "Catching up" are amber with a hollow dot. "Connecting" is grey with a hollow dot.

### Cards / Containers
- **Corner Style:** 0.75rem. The scoreboard uses 1rem on wide screens.
- **Background:** `card`, on the `surface` page.
- **Shadow Strategy:** none. See Elevation & Depth.
- **Border:** 1px `line`.
- **Internal Padding:** see Layout. Tables run to the card edge, with 1rem inside the first and last columns.

### Inputs / Fields
- **Style:** `card` fill, 1px `outline` border, 0.75rem corners, 2.75rem high. The label sits above.
- **Border colour:** fields use `outline`, not the paler `line`, so the edge is easy to see.
- **Focus:** the border turns cobalt, with a 2px cobalt outline touching it.
- **Password:** a cobalt "Show" or "Hide" text button sits inside the field.
- **Error:** one soft crimson box above the submit button.

### Navigation
- **Top bar:** 3.25rem high, chalk, with a hairline below. It holds the wordmark, team codes, connection badge, account link and theme button. When the scoreboard is out of view it shows the score. In a chase it also shows the runs needed, if there is room. Wide screens keep the wordmark.
- **Tabs:** Feed and Scorecard, in equal widths, 2.8125rem high. Text is soft ink. It darkens on hover. The selected tab is cobalt with a 2px line below. Arrow keys, Home and End move between tabs. Tabs show only below 60rem.

### Scoreboard
The most important card. It shows the batting side, innings badge, total, overs and run rates. Below come this over's balls, the match situation, the two batters and the bowler.

On a phone, hairlines separate the rows. On wide screens the balls move to the right of the total, and the batters and bowler sit in one inset strip. The batter on strike has an asterisk and stronger text.

### Ball markers
A marker is 1.75rem in the scoreboard on a phone, 2.25rem there on wide screens, and 2rem in the feed.

- **Runs:** ink on inset. A dot ball is a soft ink 0.
- **Extras:** short text such as "wd" or "2nb", styled like runs.
- **Four and six:** amber.
- **Wicket:** a white W on crimson, with no visible border. In dark mode, a dark red W on pale red.
- **Next ball:** a dashed, empty marker with a dot.

### Feed card
One card for each ball, newest first. The marker is on the left. The heading names the ball, the bowler and the striker. The description is soft ink below. A wicket adds OUT in crimson on the right. An inset row closes each over with its runs and the score.

### Scorecard table
Names are on the left and figures on the right. Rows are split by hairlines. The key figure, runs for a batter and wickets for a bowler, is ink at weight 700. Other figures are soft ink.

### Loading, empty and error states
Loading shows raised grey shapes in place of the content. The scoreboard card holds the message when the match has not started or cannot be reached. An empty feed is one card with one plain sentence.

## Do's and Don'ts

### Do:
- **Do** keep the score visible at every scroll position.
- **Do** use the named colour roles, so that dark mode works without extra rules.
- **Do** use tabular JetBrains Mono for scores and figures.
- **Do** put text in every marker and badge.
- **Do** use `outline` for form field borders.
- **Do** keep tap targets at least 2.75rem high.
- **Do** say plainly when the connection is late, and offer a next action when something fails.

### Don't:
- **Don't** add shadows, blur or gradients.
- **Don't** use amber, crimson or teal as decoration.
- **Don't** set Syne at small sizes or in running text.
- **Don't** set anything else as large as the total.
- **Don't** write labels in capitals, except the few listed under Voice.
- **Don't** add decorative motion.
- **Don't** show a control for a feature that is not built.

## Planned components

**Not built yet.** Nothing in this section exists in the app. These are the values from the approved prototype, kept for later milestones. Colour names are the roles above, and sizes are in pixels as the prototype gives them. Text styles are the ones in Typography. When a component is built, move it to Components and delete it here.

### Panels and tabs
- The prototype has four equal tabs on a phone: Feed, Predict, Chat, Ask. Tabs have 12px vertical padding. Panels have 16px padding.
- On wide screens, Predict, Chat and Ask are three equal tabs in the five-part right column. These tabs have 8px vertical padding. Panels start 16px below them.
- The prototype has no scorecard. Its place beside these tabs is still to be decided.

### Predict card
- **Card:** `card` fill, 1px `line` border, 12px radius. Padding 16px and gap 12px on a phone. Padding 20px and gap 16px on wide screens. The card and the leaderboard are 16px apart.
- **Header:** title "Predict Over 20" in headline, `ink`. Below it, 4px away, "Total runs including extras. Locks on ball 19.1." in small body, `ink-soft`.
- **Status badge:** "OPEN" in small mono, `live` text on `inset`, 1px `line` border, 8px radius, 4px by 8px padding.
- **Footer:** 4px extra space above. "10 pts exact · 3 pts adjacent" in small label, `ink-soft`, on the left. On the right, a main button that names the choice: "Lock 6–10". It has 8px by 16px padding.

### Bucket buttons
- **Grid:** three equal columns with an 8px gap: "0–5", "6–10", "11+".
- **All:** large mono with tabular figures, 12px radius, 12px by 8px padding. Colours change in 120ms.
- **Not chosen:** `inset` fill, `ink` text, 1px `line` border. The border turns `primary` on hover.
- **Chosen:** `primary` fill, `on-primary` text, 2px `primary` border.

### Leaderboard
- **Heading row:** "Match Leaderboard" in title, `ink`, on the left. "Current run" in small label, `ink-soft`, on the right. The list is 8px below.
- **List:** `card` fill, 1px `line` border, 12px radius, 1px `line` between rows.
- **Row:** 12px by 16px padding. The rank ("#1") is small mono in a 20px column, then a 12px gap, then the name in label, `ink`. The points are on the right: "64 pts · 4 exact" in small mono, `ink`.
- **Rank colour:** `primary` for first place, `ink-soft` for the rest.

### Chat
- **Messages:** 8px apart. Each is a card: `card` fill, 1px `line` border, 12px radius, 12px padding, 4px gap.
- **Message header:** the name in small label on the left. The ball ("18.4") in small mono, `ink-soft`, on the right. The prototype shows one name in `primary` and one in `ink`. It does not say why.
- **Message text:** body, `ink`.
- **Form:** a 1px `line` border on top, then 12px of padding. It sits 12px below the messages. The field and button are in a row with an 8px gap.
- **Field:** fills the row. `card` fill, 1px `line` border, 12px radius, 8px by 12px padding, body text. The placeholder is `ink-soft`: "Say something about the over...". The limit is 300 characters. On focus the border turns `primary`, with a 2px `primary` ring.
- **Send:** a main button with 8px by 16px padding.

### Ask panel
- **Header:** "Ask the match" in headline, `ink`. Below it, 4px away, "Verified answers computed directly from stored balls." in small body, `ink-soft`. Parts of the panel are 12px apart.
- **Chips:** they wrap, with an 8px gap. Each is a pill (fully round) with `inset` fill, 1px `line` border, 4px by 12px padding and small label text in `ink`. The border turns `primary` on hover. Examples: "Top scorer?", "Last wicket?". A chip fills in the question and shows its answer.
- **Form:** the same field as Chat, with no border above. The placeholder is "Ask about scores, overs, or wickets...".
- **Ask button:** a main button with 8px by 12px padding. A 16px sparkle icon sits before the label with a 4px gap.
- **Answer:** `inset` fill, 1px `line` border, 12px radius, 16px padding, 4px gap. The question is in small label, `primary`. The answer is in body, `ink`.

### AI label on feed cards
- The text "AI" in small label, `primary`. It sits at the right end of the card heading, where OUT sits for a wicket. It has no fill and no border.
- The prototype puts it on cards with AI commentary. A wicket card shows OUT and no AI label. How to show both is still to be decided.

### Where the app's rules differ
The built app is stricter than the prototype in four places. Follow the app when building these.

- Buttons, chips and fields need a 44px tap height. The prototype's are shorter.
- Field text is 16px and field borders use `outline`.
- `live` text on `inset` has a contrast of only 3.1 to 1 in dark mode. The "OPEN" badge needs another dark treatment.
- The app loads no icon font. Draw the sparkle as an inline SVG.
