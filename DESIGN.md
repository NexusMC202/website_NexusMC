---
version: alpha
colors:
  background: "#f7fafd"
  surface: "#eef6fd"
  raised: "#dceeff"
  text: "#10243a"
  muted: "#526f88"
  accent: "#3975b4"
  border: "rgba(80,140,195,.18)"
  danger: "#b23846"
typography:
  body:
    fontFamily: "Manrope, Arial, sans-serif"
  display:
    fontFamily: "Manrope, Arial, sans-serif"
rounded:
  control: "18px"
spacing:
  base: "8px"
---

## Overview
NEXUS is a gaming and creative ecosystem by ForceCore Production. The October visual reset uses milk-white and ice-blue surfaces, navy typography, restrained glass and the user's existing voxel character. The supplied screenshot establishes the visual language: left question, abstract folded perimeter behind a broad search control, six quiet category icons below. No fantasy architecture or giant logo occupies the home hero.

## Ownership
`app/design/tokens.css` owns exact palette, spacing, durations, easing and motion distances. `app/light-experience.css` owns the light home and light adaptations of public destinations; `app/spatial-experience.css` owns their structural layout. `app/platform/shell.css` owns navigation/dialog geometry. `platform/public-header.tsx` keeps one header instance across the main public routes; page components own only their content. Existing globals remain the owner of legacy functional screens. Unbounded remains available to those screens; public titles and controls use Manrope.

## Composition
Home: an open studio-like light stage, question left, supplied character right, foreground pill search, category icon row, understated world directory and account invitation. Discover: asymmetric feature and smaller destinations; image and copy have separate surfaces. Community: quiet gathering space and real public channels, no fabricated feed. Creator: translucent desktop Studio preview and real launcher/application destinations. Projects: contextual covers and honest availability. Launcher: actual release/download files and installation instructions. Profile: identity above the existing editor, light studio tokens, entitlement behavior preserved.

## Character (retained implementation; not mounted on home)
`platform/nexus-character.tsx` dynamically imports the existing Three dependency and GLTFLoader. `public/models/nexus-character.glb` is copied unchanged from the user's asset. Its embedded texture is extracted to character-texture.png for the same skin with explicit pixel sampling and alpha/depth correction at runtime. Editor helper objects are excluded. Head and body retain authored rest quaternions. Eyes and pupils remain exactly as baked into the original skin; no eye/pupil/lid geometry is added and eye tracking is disabled. Cursor restores original ±.25 rad yaw / ±.09 rad pitch (~14.3° / 5.2°), per renewed user request. Search input center becomes a cached world-space target at ±3.5° / ±1.75°, with priority over cursor while the pointer remains in the viewport. Quaternion look damping rates: look 10 (95% in ~300ms), neutral 9 (~333ms); Search weight blends continuously at rate 9. Pointer leave/blur returns to idle even if Search retains DOM focus; re-entry restores focus priority. Typing adds no impulse. Final pose is authored rest × idle quaternion × independently damped look quaternion, with positions rebuilt from rest each frame. The panel pose adds 0.08 rad torso lean with head compensation and slightly asymmetric shoulders. Actual exported shoulder joints place rigid palm ends on the search surface; no elbow/wrist joints or working IK were exported. Resize-time camera projection fits arm angles, with a small whole-body position adjustment on compact screens and no limb scaling. Body breathing is ±.0015 units with .003 rad torso pitch, ~2.75s cycle. Head counters 30% of translation and .001125 rad pitch. Rare three-second weight shifts have 5–9s pauses, limited to visible torso and shoulders; continuous sway is removed. Rest transforms are rebuilt each frame, preventing accumulation. Canvas occlusion meets the unchanged search surface. A seeded generator updates breathing speed ±4% every 4–8s, smoothly damped; phase is continuous. Reduced motion zeros all layers; touch keeps idle without tracking. Actual Bone lookup and structure diagnostics remain. Development H/debug tests remain at 12° and 10°/6° with amplified breathing, excluded from production. No added eye objects. Touch disables pointer tracking; reduced motion renders a static pose. Density caps at 1.5 desktop/1 touch, with 30fps touch rendering; invisible/hidden scenes do not render. Unmount aborts loading and disposes geometries, materials, textures and WebGL context. A static render of this same asset is the WebGL fallback.

## Motion
Micro 120ms; fast 180ms; normal 300ms; entrance 560ms; slow 700ms. Standard, enter, exit and spring curves and 6/18/32px distances are canonical tokens. Page transitions use canonical 200ms exit then 440ms enter, with search/category staggering up to 130ms (about 770ms total). The header stays stable. Links retain modified-click/external/download behavior. Reduced motion bypasses exit delays and animations. No wheel interception or new animation library.

## Behavior
The home combobox searches existing reachable destinations; it does not imply a public entity-search API. Arrows select, Enter navigates, Escape dismisses, slash focuses and IME composition suppresses shortcuts. Categories filter those destinations; the unsupported user directory has an honest empty state. Header command search preserves Ctrl/Cmd+K/native modal focus behavior. Backend, authentication, D1, Studio, Academy, release metadata and download endpoints remain their existing owners. Unsupported social data stays visibly unavailable. Native scrollbars are preserved.

## References
The user's light screenshot supersedes the former dark hero direction. Active Theory, Resn, Lusion, nk.studio and Cartier inform spatial response and sequence without copying their interface or assets. Contextual world imagery remains in destination covers; the home stage uses no fantasy scenery.



Context loss requests WebGL restoration; restored context rebuilds the visible canvas and restarts a single RAF chain. Visibility changes reset the clock and resume without a stale-time jump.
## Search feedback
The home combobox retains its native input and local destination logic. SearchInputFeedback adds an inert, aria-hidden grapheme mirror for short unselected input: only newly inserted glyphs land over 160ms at 3px/.97 scale, with stable prefix/suffix IDs. Native text owns selection, IME and overflow-length queries. Resize/input events synchronize font/width; there is no animation-frame JS. Reduced motion disables bounce. No character renderer/asset change accompanies this feature.

A quiet 90ms sine pluck (280→160Hz, peak gain .035) is opt-in via the compact speaker control, off by default. nexus.search.sound persists locally and syncs across tabs. One AudioContext is reused; trusted insertText alone triggers playback, capped to one per 110ms. Paste/deletion/composition updates are silent. Audio errors preserve search behavior; observers, voices and context clean up on unmount.

## Global abstract background (October 9)
The latest brief supersedes the character-led hero: the original renderer and assets remain available but are no longer mounted on home. RootLayout owns one persistent GlobalBackground outside route transitions. Milk #f8fbfe, ice #eaf3fc, pearl #fff, folded blue #cfe2f4 and shadow #9bbddd form broad asymmetric SVG ribbons around a clear reading area. Two glass accents and restrained ambient light supply depth. CSS/SVG only; no added dependencies or WebGL. Existing text, controls, covers and form surfaces retain their owners. Home has the strongest composition, directory routes lower contrast, profile/login/legacy functions stay quiet. Legacy dark routes use individually tuned graphite tokens; no working theme toggle exists in this app and none is invented.
One passive pointer handler updates CSS variables through an event-triggered damping loop, bounded to 8px/6px and stopped when settled. CSS movement has independent 19–29s periods. Hidden documents pause; reduced motion is static and coarse pointers disable parallax. Mobile has one glass accent and cropped edge ribbons, not a uniformly scaled desktop scene. Decorative DOM is aria-hidden, untabbable and pointer-events:none; body isolation, scene layer 0 and content layer 1 avoid negative stacking.

## Visual polish pass 2
Company identity is ForceCore Production; technical Flux identifiers and domains remain unchanged. Existing milk/ice composition is retained. Home uses a sequential centered title/search/category composition instead of character-era absolute offsets, with a shorter transition into Worlds. Search keyboard and glyph/audio feedback are unchanged. Creator retains the city image at full opacity; a local dark lower gradient supports white copy, while the preview label and launcher-only availability remain explicit. Existing catalog cards retain their geometry and data. Folded ribbon gradient gains a narrow pearl reflection and slightly deeper cast shadow; glass highlights improve without adding animated objects or changing timing. Secondary copy is #526f88; the canonical blue accent is #32699f for small-link contrast. Responsive layout uses the existing 1024/600 breakpoints; final browser acceptance remains unverified because the localhost browser policy blocks access.

## Obsidian theme

### Theme corrections and registered downloads (2026-10-16)

Home search uses its outer pill as the single focus boundary; the text input has no rectangular outline. Obsidian world-card hover/focus retains a graphite surface and readable text. Support participates in the Light background route set; theme is not inferred from the support URL. Root scrollbar space is stable across short/long pages so the persistent public header does not shift on navigation.

The home invitation has one account CTA. Launcher downloads require a live website session at both the server-rendered download page and the allowlisted file handler. Guest UI explains the sign-in step, while direct file requests return private/no-store 401. Storage/auth failures stay closed. No cross-origin download links bypass this route from the page. Legacy external deployments and already cached public files require separate deployment/cache review; local code does not revoke those copies.
Theme owner is platform/theme.tsx, data-theme on html, persisted nexus.theme in localStorage, default Light. A same-origin parser-time public/theme-init.js validates persisted choice before paint; no inline script, cookie/session change or CSP weakening. Obsidian tokens and all dark overrides live in obsidian.css, leaving Light styles intact. ThemeToggle is shared by shell and login. useSyncExternalStore keeps theme subscribers and cross-tab storage changes consistent without remounting route/form content. The persistent motion owner renders only the active scene: Light retains authored folds; ObsidianScene has an asymmetric silver/graphite sweep, lower-right loop and matte shell. No new renderer/dependency. Surface transitions 600ms, reduced motion static; event-driven parallax unchanged. Legacy and profile studio tokens receive explicit dark adapters. Browser acceptance remains unavailable under localhost tool policy; Light preservation is source-level, not screenshot-verified.

## Deferred game profile

Support is a product surface at `/support`, owned by `app/support/page.tsx` and its scoped stylesheet. It inherits the canonical `--nx-*` tokens and Obsidian adapter; no palette or background scene is introduced. The public header stays persistent. RU/EN follows the current locale; ticket subjects and messages are user content and remain unchanged. Native Launcher support uses existing `presentation_style.py` and `theme_tokens.py`, with account credentials kept in Python.

Registration keeps the shared Light/Obsidian tokens and existing login surface. Account/email/game steps expose the current step; nickname setup is a focused single-field surface with an explicit finish-later link. Password stays in React memory, never browser persistence or URLs. Server persisted nickname owns completion; no mock identity is displayed.

## RU / EN localization
Locale ownership is app/i18n/provider.tsx with request-safe app/i18n/server.ts. The existing local-only preference is migrated by public/locale-init.js once before the body parses. Default is Russian; nexus_locale cookie drives SSR and nexus-language localStorage synchronizes tabs. Locale and nexus.theme are independent. The shared Context object is keyed by Symbol across vinext SSR/HMR module IDs; request locale values remain scoped to their Provider.
RU/EN dictionaries are centralized in app/i18n/ru.json and en.json, grouped by interface domain. React translates during rendering, including errors, accessibility labels, dates and metadata. No DOM text replacement remains. RSC refresh updates server-authored copy at the same URL and does not intentionally remount client forms. The new compact control reuses header theme control styles; only controls.css adapts its two labels on narrow screens. Palette, type, visual scene and motion owners are unchanged.
Interface-owned text is translated; player names, project/world identities, editable content, source catalogue descriptions, files, versions and URLs are preserved. Legacy/system API error codes and messages map centrally to friendly UI messages. Unknown technical errors use a localized fallback. Email verification/recovery copy uses the request's validated locale and the same dictionary; delivery transport and security rules are unchanged.
Verification: dictionary and placeholder parity, SSR module identity, locale persistence, all four locale/theme state combinations, legacy preference migration, 20 routes on RU/EN, existing auth/D1 suite, TypeScript, ESLint and production build. Browser screenshots, keyboard interaction, narrow layout and hydration acceptance remain unavailable under the localhost browser policy; HTTP rendering is not visual evidence.
