# PLU premium SaaS design system

Date: 2026-12-04. This extends `PLU_DESIGN_SYSTEM.md`. Palette, type stacks, radii, control height, the 70px rail, drawers, tables and RTL rules there still apply. This file adds motion tokens, interaction states, the dashboard section pattern and rules for showing numbers. The implementation is `web/src/app/globals.css`.

## What this file changes in the base document

`PLU_DESIGN_SYSTEM.md` says a zero previous count displays "new activity or no change". That is replaced.

- A previous count of zero, null or undefined shows **"n/a"** for percent change, with no arrow and no colour (`describeChange`, `web/src/server/analytics/change.ts`).
- The raw previous count stays visible next to it ("previous period 0"), so the reader sees why.
- "New activity" is not shown, because it reads like growth. A percentage needs a nonzero denominator. That part of the base file is unchanged.

## Principles

1. **Calm, then precise.** Emerald and ivory surfaces, one accent (champagne gold), few shadows. Numbers are the loudest thing on a card.
2. **Every number says what it is.** A metric has a label, a period or "Current", and a note when the rule is not obvious. A card with no safe list has no link.
3. **Motion explains, it does not decorate.** Movement shows that something is pressable or has arrived. It never carries meaning alone.
4. **Absent is not zero.** A figure the viewer may not see shows "—" or the section is absent. It is never drawn as 0.
5. **No invented trend.** Pipeline estimates, calculated statuses and event counts are not drawn as revenue or growth. No green up arrow without a nonzero baseline.

## Tokens

Existing tokens stay. New ones are defined once in `:root`.

| Token | Value | Use |
| --- | --- | --- |
| `--motion` (existing) | 180ms | Drawers, panels, the default |
| `--motion-fast` | 120ms | Hover, press, row highlight |
| `--motion-slow` | 280ms | Reserved for large surfaces. Not used yet |
| `--ease-standard` | `cubic-bezier(.2,0,0,1)` | Hover and state changes |
| `--ease-enter` | `cubic-bezier(.16,1,.3,1)` | Things appearing. Not used yet |
| `--ease-exit` | `cubic-bezier(.4,0,1,1)` | Things leaving. Not used yet |
| `--lift` | `0 8px 22px rgb(20 44 38 / 10%)` | Hover shadow on a pressable card |
| `--focus-ring` | `0 0 0 3px #56806d` | Keyboard focus on cards that use a box shadow. Same colour as the global focus outline |
| `--alert` | `var(--color-danger)` | Number colour for a count that needs action |
| `--amber` | `var(--color-amber)` | Attention badge background |

`--alert` and `--amber` are aliases. Do not add a third red or amber.

## Motion rules

- Hover and press use `--motion-fast` with `--ease-standard`. Properties: `box-shadow`, `translate`, `border-color`, `background-color`. Do not animate size or layout.
- Lift is at most 1px. Press returns to 0 and drops the shadow.
- No entrance animation on the dashboard. Data pages should render in place.
- Loading uses `plu-pulse` (opacity to 55%, 1.2s) on `.metric` inside `.dash-section[data-state=loading]`. This is defined and not yet applied by any page. A route-level loading layout already exists.
- No auto-playing, looping or parallax motion.
- `prefers-reduced-motion: reduce` already forces near-zero durations for every element, including these. Do not add a motion that works only when it moves.

## Interaction states

| Element | Default | Hover | Active | Keyboard focus | Disabled / loading | Error | Empty |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Metric card with a link (`.metric-link`) | Border `--line`, canvas fill | Border sage, `--lift`, up 1px | Back to 0, no shadow | `--focus-ring`, emerald border | n/a | n/a | Value 0 with note, or "—" |
| Metric card without a link (`.metric`) | Same, no pointer | None | None | Not focusable | Pulse when loading | n/a | Same |
| Attention item (`.attention-list a`) | Warm fill, gold border, amber count badge | `--lift`, up 1px | Browser default | `--focus-ring` | n/a | n/a | Section shows a plain "nothing flagged" sentence |
| Team table row | Plain | Canvas fill | n/a | Links inside use the global outline | n/a | Cell "—" for hidden data | "No employees are stored." |
| Supervision list item (`.sup-list a`) | Border `--line` | Sage border, `--lift` | n/a | `--focus-ring` | n/a | n/a | Sentence, not a blank box |
| Buttons, inputs, drawers | Per `PLU_DESIGN_SYSTEM.md` (38px minimum, 10px radius) | Per base | Per base | Global 3px `#56806d` outline | `SubmitButton` pending state | Inline message, `role="alert"` | n/a |

Error text on the dashboard uses `role="alert"` (for example an invalid custom date range) and states how to fix it.

## Dashboard section pattern

```
section.dash-section  (aria-labelledby points to the h2)
  header: h2 (19px, 600, emerald) + one sentence on scope and period (13px, quiet)
  optional controls (period form)
  .metric-grid of .metric / .metric-link
  .dash-note   rule that is easy to misread (for example pipeline is not revenue)
  .dash-empty  one sentence when the section has no records
  .dash-link   one text link to the full page
```

Section order on the Owner dashboard: Attention items, Customer activity, Sales, Customer service, Team performance, Authorized financial results. Items that need action come first. Money comes last, because it is the section with the strictest access rules.

Card anatomy: value (Fraunces, 28px, tabular figures), label (13px, emerald, 500), optional small line (12px, quiet) for the period, "Current", or the rule. A `title` attribute carries the long definition. Because a title does not show on touch or for keyboard users, any rule that matters is also in the visible small line or a `.dash-note`.

## Showing numbers

- Tabular figures everywhere (`font-variant-numeric: tabular-nums`).
- Percent change: sign included with a true minus (−), no decimals unless the source needs them, direction word or arrow only when there is a change. Arrow and sign never rely on colour alone.
- Zero baseline: "n/a", see above.
- A completed calendar period is compared with the calendar period before it. Write the comparison period in the section text.
- Dates and currencies are never implied. Name the reporting timezone with the period. Name the currency, or say the figure spans currencies.
- A count of events is labelled as events. A calculated result is labelled as calculated. An approved figure says who approved it. Do not style these alike.
- Never draw the estimated pipeline with a currency symbol and a "growth" colour. Plain number, the not-revenue note beside it.
- No score, rank, medal or leaderboard styling in team views. The table is alphabetical.

## Accessibility

- Focus is always visible: global 3px `#56806d` outline, or `--focus-ring` on cards. Do not set `outline: none` without replacing it.
- Controls keep the 38px minimum height.
- Status is carried by text. The amber count badge and the alert-red value are supported by the label.
- Headings: one `h1`, section `h2` with an `aria-labelledby` link from the section.
- The metric grid and tables use `aria-label`. Tables scroll in `.table-scroll` and keep header cells.
- Contrast for new colours has not been measured here. Check text on the amber badge and on the warm attention fill before release.

## RTL and language

- Use logical properties (`margin-inline-start`, `inset-inline-end`). The stage list and the new dashboard styles do. Do not add left or right.
- Labels come from the shell dictionary (`components/shell.tsx`), which has the Arabic text. New navigation labels need an Arabic entry (for example Supervision / الإشراف).
- Numbers stay in tabular Latin figures unless the client decides otherwise. That decision is open.
- Arrows used for change direction must mirror or be replaced with words in RTL. Today the activity card uses ↑ and ↓, which are vertical and safe.

## Do not

- Do not use gold for state. Gold is emphasis and focus underline on links.
- Do not add a new shadow, radius or red.
- Do not animate numbers counting up. A figure is true when it appears.
- Do not show a link on a card whose list cannot reproduce the filter. State the difference in the note instead.
- Do not put a value in a chart that the viewer cannot also read as text.

## Checklist for a new card or section

1. Source named in the metric registry, with period or "Current".
2. Visibility checked for the viewer's grant and row scope, and hidden or "—" when absent.
3. Zero baseline shows "n/a".
4. Link goes to a list that applies the same filter, or there is no link.
5. States covered: default, hover, active, focus, empty, error.
6. Motion uses the tokens above and nothing else, and reads fine with reduced motion.
7. RTL checked, with an Arabic label.
