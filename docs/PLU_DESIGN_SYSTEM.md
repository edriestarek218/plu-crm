# PLU design system

The workspace uses Deep Emerald (#142C26) for navigation and primary actions, Warm Ivory (#F4F1E9) for warm surfaces, Porcelain (#FFFFFF) for records, Charcoal (#202421) for type, Muted Sage (#A8B4A2) for neutral accents and Champagne Gold (#C6AC79) for emphasis on dark surfaces. Secondary text on light surfaces uses a deeper sage for legibility.

The implementation lives in web/src/app/globals.css. The sans stack prefers IBM Plex Sans and falls back to Segoe UI and Tahoma. Headings use the Fraunces and Georgia stack. The layout makes no external font requests. Dashboard numbers use tabular figures.

Controls use a 38px minimum height and a 10px radius. Larger surfaces use 16px corners. The shell uses a 70px desktop rail and 250px overlay. Logical inline spacing mirrors in RTL. At widths up to 900px and on devices without hover, navigation opens in a native modal drawer. Native dialogs support Escape and focus containment. Reduced-motion preferences override the 180ms transitions.

Use FormDrawer for short creation flows, SubmitButton for confirmed server-action submissions, and the shared loading layout for navigation. Complex records retain dedicated routes. Tables use a single horizontal row separator, start-aligned headers, hover feedback and local overflow wrappers. Keep server-side filters and paging in their existing loaders.

Keep dates, currencies, comparison periods and permission scopes explicit. A zero previous count displays new activity or no change. Percentage growth requires a nonzero denominator. Use empty states for a period without records.

Powered by ScorTech
