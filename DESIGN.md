# DESIGN.md — Technion 4 de lazy

The design rules for every extension surface: the popup, settings, About, welcome, study tools (slides, course,
video, study mode) and the optional site theme. The source of truth is the tokens in `src/css/tsk.css`. This file
explains them; if the two disagree, fix one of them.

The structure follows the open DESIGN.md format collected in
[VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md) (MIT). Only the format and general
principles were used. No brand's colours, logos, fonts or assets were copied, and this extension is not affiliated
with any company that project describes.

## 1. Visual theme

Calm, quick and trustworthy: a study tool, not a storefront. Plain surfaces, one blue accent, rounded cards,
generous spacing, Hebrew first and right-to-left. Emoji serve as section markers, not decoration. Each screen has
one primary action.

## 2. Colour palette and roles

| Role                   | Token                 | Light     | Dark      | Notes                                         |
| ---------------------- | --------------------- | --------- | --------- | --------------------------------------------- |
| Page background        | `--tsk-bg`            | `#f0f2f5` | `#18191a` |                                               |
| Card / surface         | `--tsk-surface`       | `#ffffff` | `#242526` |                                               |
| Text                   | `--tsk-text`          | `#050505` | `#e4e6eb` |                                               |
| Secondary text         | `--tsk-muted`         | `#65676b` | `#b0b3b8` | 5.7:1 on white, 7.3:1 on dark surface         |
| Accent (fills, focus)  | `--tsk-accent`        | `#0866ff` | `#1f6feb` | white text on it: 4.8:1 / 4.6:1               |
| Accent as text / links | `--tsk-accent-text`   | `#0866ff` | `#4599ff` | 4.8:1 on white, 5.3:1 on dark surface         |
| Divider / border       | `--tsk-divider`       | `#e4e6eb` | `#3e4042` |                                               |
| Positive / negative    | `--tsk-positive/-neg` | `#31a24c` | same      | never the only signal; pair with text or icon |
| Warning box            | `--tsk-warning-*`     | `#fff7e0` | `#3b3220` | 8.7:1                                         |

Rules: text must reach at least **4.5:1** (3:1 for 18px+ bold); focus rings and control borders at least **3:1**.
Never use colour alone to convey state. Brand colours of other services (WhatsApp green, PayPal, Instagram) appear
only on that service's own button, with white or dark text that passes 4.5:1.

## 3. Typography

- Stack: `--tsk-font` (Segoe UI, system-ui, Noto Sans Hebrew…). No web fonts are downloaded.
- Sizes: 12 / 13.5 (body in the popup) / 15 (body on pages) / 17 (section titles) / 20–24 (page titles). The
  timer is the only display size.
- Hebrew body text has a line-height of at least 1.5. Numbers and times use `font-variant-numeric: tabular-nums` and
  `direction: ltr`.

## 4. Components

- **Buttons:** an 8px radius and 8px × 12px padding. Primary buttons are the accent fill with white text;
  secondary buttons use `--tsk-press`. Disabled buttons are 55% opacity with a not-allowed cursor and keep their
  label.
- **Cards** (`.sl-card`, `.about-profile`, `.tsk-donate`, `.tsk-social`): surface colour, 12–16px radius, a
  1px divider border, and a soft shadow at most.
- **Link tiles** (popup links tab): a bundled icon or a local letter badge. No remote icons, ever.
- **Notes** (`.sl-note`, `.tsk-links-note`): muted 11.5–13px text for terms, privacy and "last checked" dates.
- **Support card:** optional and low-key. It is visually quieter than any study feature, and its text always says
  donations unlock nothing.
- **Next step** (`.tsk-next`, `src/js/next_step.ts`; `.nx` in the Panopto panel): after a finished workflow, one
  sentence and at most three buttons, accent-soft background with an accent inline-start edge, ✕ and Escape to
  dismiss, `role="status"`. A button only focuses, opens or fills; the real control still does the work. Never after
  trivial toggles, never suggests sending email, never guesses about the student. Coverage:

    | Finished action                         | Next step offered                                            |
    | --------------------------------------- | ------------------------------------------------------------ |
    | Outlook connected                       | read the open email / list recent / new email                |
    | Email read                              | reply-all if there are other recipients, else reply; to text |
    | Draft saved                             | open it in Outlook and send yourself; "another draft"        |
    | Outlook error                           | reconnect / other email / ask Technion to approve the app    |
    | Course files downloaded                 | summary of all material (focus only)                         |
    | Course pack downloaded                  | open NotebookLM                                              |
    | Course summary / plan / site sent to AI | plan (or pick exam date) → study site → download files       |
    | Slides or video preset sent to AI       | the next preset in that material's order (focus only)        |
    | Panopto transcript / preset             | summary, then the next preset (focus only)                   |
    | Questionnaire saved                     | the suggested plan if any, else set up reminders             |
    | Questionnaire skipped                   | add one mission yourself                                     |
    | Mission done                            | the next open mission, or plan one for tomorrow              |
    | Reminders turned on                     | send a test reminder                                         |
    | Calendar file downloaded                | how to import it on the phone                                |

- **Contact card:** Instagram and LinkedIn as plain links. It is separate from the donation card and is not
  addressed to any particular group of students.

## 5. Layout and spacing

- A 4px base unit, using 4 / 8 / 12 / 16 / 24.
- Popup: 1 column of 360–420px, with tiles in 2 columns. Pages: one centred column of at most 760px.
- Logical properties (`margin-inline-start`, `padding-inline`) so RTL and LTR both work without overrides.

## 6. Depth and elevation

Three levels only: flat (page), card (`--tsk-shadow`) and overlay (`--tsk-shadow-lg`, for menus and the in-page AI
panel). Dark mode uses darker shadows rather than lighter surfaces alone.

## 7. States, motion and accessibility

- Every interactive element gets a visible `:focus-visible` ring: 3px accent, 2px offset.
- The themes are `light`, `dark` and `auto` (via `resolveTheme()` → `html[tplus="dm"]`). Every token has both
  values.
- Motion is limited to short colour or opacity transitions. `prefers-reduced-motion: reduce` turns them off.
- Pages must still work at 200% zoom and 320px width without horizontal scrolling of the main text.
- Live status text uses `aria-live="polite"`. Icon-only controls need an `aria-label`. External links use
  `target="_blank" rel="noopener noreferrer"`, and their label should say they open a new tab when that isn't
  obvious.

## 8. Do / don't

Do:

- Keep one primary action per screen.
- Write in plain Hebrew and address every student the same way.
- Show "last checked" dates and conditions next to any offer.

Don't:

- Use pressure tactics, countdowns, guilt copy, gendered targeting or fake scarcity.
- Use third-party images, fonts or scripts loaded at runtime.
- Hide or move a site's own controls in the site theme.
- Imply the extension is official or endorsed by the Technion.

## 9. Site theme (Technion pages)

An opt-in visual layer (`src/js/site_meta.ts`) for Moodle, Panopto, grades, SAP, WebWork, CS sites and other
`*.technion.ac.il` pages, switchable per site.

- It changes colour, corner radius, card shadow and the focus ring only. It has no rules for display, position,
  visibility or size.
- It is wrapped in `@scope (html) to (<extension widgets>)`, so the extension's own panels are never restyled.
- Its link colour is `#0a5ad4` on light pages (6.1:1) and `#6aa8ff` on dark (7.3:1).
- Turning it off removes the `<style>` element immediately; no reload is needed.
- If a site breaks or loses contrast with it, add that site's group to the default-off list instead of patching
  around it.

## 10. Moodle theme (Moodle pages)

A fuller, opt-in theme for the supported Moodle hosts, in `src/css/moodle_theme.css`. It is loaded by the Moodle
content script and stays inert until `site_meta.ts` sets `html[tsk-mt]`.

- **Look:** a calm, student-focused layout. The page has a lavender wash (`#f4f2fb`), cards are white with a 1px
  accent-tinted hairline and a 14px radius, the single indigo accent is `#2b3fd1` (7.7:1), and the ink is navy
  (`#0b1640`). Buttons, tabs, badges and search fields are pills. Headings are 800 weight with tight
  letter-spacing; breadcrumbs work as small spaced "eyebrow" labels. These were inspired by modern no-code product
  sites; the colours, type and shapes are the extension's own.
- **Dark:** Moodle's night mode (`html[tplus-darkMode]`) swaps the tokens: page `#0f1122`, surface `#181b30`, ink
  `#e9ebf7` (14.3:1), muted `#a9aecb` (7.8:1), accent `#98a8ff` (7.6:1). Filled buttons use dark text in dark mode.
- **Scope:** everything sits inside `@scope (html[tsk-mt]) to (…)`. The excluded regions are editors (TinyMCE,
  Atto, contenteditable), file pickers, quiz questions (`.que`), media and the extension's own panels. Login, quiz
  attempt/summary/review and the assignment-submission editor never get the attribute.
- **Properties:** colour, border, radius, shadow, font weight/spacing and small padding only. Never display,
  position, order, visibility or content. A regression test compares every element's display, position,
  visibility, order and text with the theme off and on.
- **Course index at the top** (`html[tsk-mt-index="top"]`): a layout option the user chooses. The open index
  drawer becomes a full-width strip (`clamp(150px, 28vh, 260px)`) with column flow and horizontal scroll. The page
  and the blocks drawer start below it.
