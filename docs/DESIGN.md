# Design

The visual design comes from Stitch (Google), not Figma.

- **Stitch project:** "Curator Dashboard - Add a New Classic Record"
- **Project ID:** `422215331341163074` (desktop, text-to-UI)
- **Access:** the `stitch` MCP server (`list_projects`, `list_screens`, `get_screen`).

## Theme

| Setting | Value |
|---|---|
| Mode | Light, `FIDELITY` variant |
| Headline font | Noto Serif (`font-serif`) |
| Body / label font | Manrope (`font-sans`) |
| Roundness | 8px (`ROUND_EIGHT`); buttons use `rounded-full` |
| Seed colours | primary `#3E2723`, secondary `#D2B48C`, tertiary `#9E2A2B`, neutral `#FDFCF0` |

## Colour tokens

Defined once in `web/src/app/globals.css` (`@theme`). Use the Tailwind utilities, never raw hex.

| Token | Hex | Stitch role | Typical use |
|---|---|---|---|
| `primary` | `#271310` | primary | Text, primary buttons |
| `primary-container` | `#3e2723` | primary_container | Button hover |
| `secondary` | `#725a39` | secondary | Links, accents |
| `tertiary` | `#9e2a2b` | tertiary override | Errors, destructive text |
| `tertiary-surface` | `#fff0ef` | (derived) | Error backgrounds |
| `surface` | `#fbfaee` | surface / background | Page background, button text |
| `surface-low` | `#f5f4e8` | surface_container_low | Hover fills, panels |
| `surface-lowest` | `#ffffff` | surface_container_lowest | Cards, inputs |
| `on-surface-variant` | `#504442` | on_surface_variant | Secondary text |
| `muted` | `#765f5c` | (derived) | Placeholders, hints |
| `outline-variant` | `#d3c3c0` | outline_variant | Borders |
| `success` / `success-surface` | `#2f5d2a` / `#f0f7ee` | (derived) | Success states |
| `warning-surface` | `#fff7e6` | (derived) | Warning backgrounds |

Examples: `bg-primary text-surface hover:bg-primary-container`, `border-outline-variant/70`.

## Known exceptions

- `opengraph-image.tsx` files use literal hex values because the image renderer cannot read CSS variables.
  Keep them in sync with the table above.
- `follow-button.tsx` (`#5b403c`) and `vehicle-report-form.tsx` (`#406c50`) still use one-off hex values.
