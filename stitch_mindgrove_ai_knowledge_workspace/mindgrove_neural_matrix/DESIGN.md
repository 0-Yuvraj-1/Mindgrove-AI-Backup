---
name: Mindgrove Neural Matrix
colors:
  surface: '#0f1321'
  surface-dim: '#0f1321'
  surface-bright: '#353948'
  surface-container-lowest: '#090e1b'
  surface-container-low: '#171b29'
  surface-container: '#1b1f2e'
  surface-container-high: '#262938'
  surface-container-highest: '#303444'
  on-surface: '#dfe1f6'
  on-surface-variant: '#bbc9cd'
  inverse-surface: '#dfe1f6'
  inverse-on-surface: '#2c303f'
  outline: '#859397'
  outline-variant: '#3c494c'
  surface-tint: '#2fd9f4'
  primary: '#8aebff'
  on-primary: '#00363e'
  primary-container: '#22d3ee'
  on-primary-container: '#005763'
  inverse-primary: '#006877'
  secondary: '#ddb7ff'
  on-secondary: '#490080'
  secondary-container: '#6f00be'
  on-secondary-container: '#d6a9ff'
  tertiary: '#ffd0e3'
  on-tertiary: '#620040'
  tertiary-container: '#ffa6cf'
  on-tertiary-container: '#8f1e62'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#a2eeff'
  primary-fixed-dim: '#2fd9f4'
  on-primary-fixed: '#001f25'
  on-primary-fixed-variant: '#004e5a'
  secondary-fixed: '#f0dbff'
  secondary-fixed-dim: '#ddb7ff'
  on-secondary-fixed: '#2c0051'
  on-secondary-fixed-variant: '#6900b3'
  tertiary-fixed: '#ffd8e7'
  tertiary-fixed-dim: '#ffafd3'
  on-tertiary-fixed: '#3d0026'
  on-tertiary-fixed-variant: '#85145a'
  background: '#0f1321'
  on-background: '#dfe1f6'
  surface-variant: '#303444'
typography:
  display-xl:
    fontFamily: Plus Jakarta Sans
    fontSize: 48px
    fontWeight: '600'
    lineHeight: 56px
    letterSpacing: -0.03em
  display-xl-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 32px
    fontWeight: '600'
    lineHeight: 40px
    letterSpacing: -0.02em
  display-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 36px
    fontWeight: '600'
    lineHeight: 44px
    letterSpacing: -0.025em
  display-lg-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 28px
    fontWeight: '600'
    lineHeight: 36px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
    letterSpacing: -0.02em
  headline-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 20px
    fontWeight: '500'
    lineHeight: 28px
    letterSpacing: -0.015em
  headline-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 24px
    letterSpacing: -0.01em
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 26px
    letterSpacing: -0.005em
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 22px
    letterSpacing: 0em
  body-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 18px
    letterSpacing: 0.01em
  label-md:
    fontFamily: JetBrains Mono
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
    letterSpacing: 0.04em
  label-sm:
    fontFamily: JetBrains Mono
    fontSize: 10px
    fontWeight: '500'
    lineHeight: 14px
    letterSpacing: 0.06em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1.5rem
  margin: 2rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2.5rem
---

## Brand & Style

This design system defines an ethereal, highly intelligent cognitive habitat designed for an AI-powered personal second brain. The target audience encompasses researchers, knowledge workers, polymaths, and technologists who require an unobtrusive, deeply focused sanctuary to synthesize complex knowledge.

The visual style merges **futuristic glassmorphism** with **bioluminescent organic cybernetics**. The interface evokes the sensation of peering into a tranquil nocturnal greenhouse intertwined with an advanced neural processor. Deep obsidian and cosmic midnight indigo backdrops recede indefinitely, allowing semi-translucent frosted glass surfaces to float in calm spatial harmony. Luminous synaptic currents—spectral cyans, electric purples, and warm synaptic coralline embers—signal active cognition, automated synthesis, and data links without cluttering the user's field of view. The emotional atmosphere is meditative, exceptionally clear, expansive, and intellectually empowering.

## Colors

The palette is engineered for prolonged sessions in low-light environments, rooted in deep cosmic neutrals with focused bioluminescent accents.

### Core Canvas & Surfaces
- **Canvas Base (`#070913`)**: The deepest obsidian void behind all layers.
- **Surface Deep (`#0b0f1d`)**: Tonal substrate for nested panels and workspace sidebars.
- **Surface Elevated (`#121829`)**: Base tone for floating cards, node inspectors, and tool palettes.
- **Glass Panel (`rgba(255, 255, 255, 0.035)`)**: Primary substrate with `backdrop-filter: blur(24px)`.
- **Glass Border (`rgba(255, 255, 255, 0.08)`)**: Fine hair-thin perimeter boundary.
- **Active Glass Border (`rgba(99, 102, 241, 0.3)`)**: Resonant neural indigo edge glow.

### Bioluminescent Accents
- **Primary — Electric Cyan (`#22d3ee`)**: Signals immediate attention, cognitive active states, live cursor presence, and core interactive triggers.
- **Secondary — Neural Violet (`#a855f7`)**: Represents associative pathways, conceptual links, AI query transformations, and synthesis layers.
- **Tertiary — Synaptic Pulse (`#f472b6` & `#fb923c`)**: Used for serendipitous connections, warm memories, active node stimulation, and warning highlights.

### Functional Typography Spectrum
- **Text High-Contrast (`#f8fafc`)**: 98% brightness for primary readable body text and major headlines.
- **Text Mid-Spectrum (`#94a3b8`)**: Muted secondary info, metadata, and pathway labels.
- **Text Ghost (`#475569`)**: Structural delimiters, timestamps, and idle placeholders.

## Typography

The typographic hierarchy is calibrated for sustained cognitive parsing:

- **Display & Headlines (`Plus Jakarta Sans`)**: Delivers subtle geometric precision with rounded human cadence. Tightly tracked (`-0.03em` to `-0.015em`) to preserve crystalline authority across dark illuminated fields.
- **Body & Continuous Text (`Inter`)**: Engineered for pristine optical rendering on high-DPI displays over frosted backdrops. Generous line heights (`1.55` to `1.625`) ensure effortless vertical scanning without eye fatigue.
- **Data, Code & Nodes (`JetBrains Mono`)**: Provides strict structural grounding for AI model inference speeds, connection weights, graph coordinates, and contextual tags. Elevated tracking (`0.04em` to `0.06em`) improves character differentiation against glowing edges.

## Layout & Spacing

The spatial architecture employs a dynamic, adaptive fluid canvas:

### Structural Model
- **Macro Viewport**: An unbounded 2D/3D spatial infinite canvas with fixed viewport dock zones (top command bar, left neural tree navigator, and right contextual inspector).
- **Workspace Grid**: When navigating structured documents or dashboard matrices, the layout defaults to a 12-column responsive fluid grid with `1.5rem` gutters and `2rem` safe screen margins.
- **Micro Rhythms**: Component internals strictly adhere to a 4px/8px modular scale (`0.25rem` through `2.5rem`), keeping interactive nodes compact while affording reading planes room to breathe.

### Responsive Reflow Rules
- **Desktop (>= 1280px)**: Triple-pane constellation: Tree Directory (`280px` fixed), Central Workspace (Fluid), Contextual Inspector (`360px` fixed).
- **Tablet (768px - 1279px)**: Inspector collapses into a floating translucent overlay drawer; main canvas and tree navigation retain side-by-side coherence.
- **Mobile (< 768px)**: Single viewport focus. Navigation transforms into a floating bottom pill island. Gutters compress to `1rem` and margins to `1rem`. All font scales switch to `-mobile` tokens.

## Elevation & Depth

Visual hierarchy does not rely on opaque grey tiers or harsh drop shadows. Instead, it uses **luminous physical stratification** composed of translucency, multi-tier backdrop diffusion, specular perimeter illumination, and chromatic back-glows.

### Depth Stratification Tiers
1. **Tier 0 — The Cosmic Ground (`#070913`)**: Flat, non-interactive foundation harboring subtle radial synaptic gradients (`radial-gradient(circle at x y, rgba(34, 211, 238, 0.08), transparent 70%)`).
2. **Tier 1 — Base Panels & Rails**: Background `rgba(11, 15, 29, 0.65)`, backdrop blur `16px`, hairline border `1px solid rgba(255, 255, 255, 0.06)`.
3. **Tier 2 — Floating Artifacts & Cards**: Background `rgba(18, 24, 41, 0.55)`, backdrop blur `24px`, top-edge specular border `1px solid rgba(255, 255, 255, 0.12)`, side/bottom border `1px solid rgba(255, 255, 255, 0.04)`. Ambient drop shadow: `0 12px 32px -4px rgba(0, 0, 0, 0.5)`.
4. **Tier 3 — Command Palettes, Modals & Active Nodes**: Background `rgba(18, 24, 41, 0.85)`, backdrop blur `32px`. Perimeter border `1px solid rgba(99, 102, 241, 0.4)`. Synaptic back-glow: `box-shadow: 0 0 24px -2px rgba(34, 211, 238, 0.25), 0 20px 40px -8px rgba(0, 0, 0, 0.7)`.

## Shapes

The design language balances organic neurology with clean computational precision via Level 2 roundedness:

- **Cards, Modals, and Main Panels**: Styled with `rounded-xl` (`1.5rem` / `24px`) to preserve a tactile, ergonomic pebble silhouette.
- **Controls, Input Fields, and Chips**: Constructed using `rounded-lg` (`1rem` / `16px`) to invite touch and click interactions.
- **Pills, Status Nodes, and Search Portals**: Fully rounded capsule contours (`rounded-full` / `9999px`) honoring the bioluminescent synapse metaphor.
- **Hairline Contours**: All shapes utilize a continuous 1px internal or center border representing precision optical glass.

## Components

### Buttons
- **Primary Bioluminescent Action**: Capsule shape (`rounded-full`), solid cyan fill (`#22d3ee`) transitioning to vibrant violet (`#8b5cf6`) on hover. Dark obsidian label text (`#070913`, font weight 600). Outer halo glow `0 0 20px rgba(34, 211, 238, 0.4)`.
- **Secondary Glass Action**: Translucent pill `rgba(255, 255, 255, 0.05)`, border `1px solid rgba(255, 255, 255, 0.12)`, text `#f8fafc`. Hover triggers `background: rgba(255, 255, 255, 0.1)` and border `rgba(99, 102, 241, 0.4)`.

### Streamlined Command Search & Input Fields
- Floating pill-capsule or rounded-lg shell with `rgba(255, 255, 255, 0.04)` fill and `backdrop-filter: blur(20px)`.
- Resting border is a whisper of white light: `rgba(255, 255, 255, 0.08)`.
- Focused state activates an illuminated cyan-indigo gradient stroke with a trailing synaptic point light (`box-shadow: 0 0 16px rgba(34, 211, 238, 0.35)`). Placeholder text rests at `#475569`.

### Chips & Semantic Tags
- Micro capsules with height `28px`, padding `0 12px`, typography `label-sm`.
- Translucent backdrop `rgba(255, 255, 255, 0.03)` with tinted neon borders matching the category:
  - *Synthesis Tag*: Violet border `rgba(168, 85, 247, 0.3)`, text `#d8b4fe`.
  - *Active Neuron*: Cyan border `rgba(34, 211, 238, 0.3)`, text `#67e8f9`.
  - *Memory Anchor*: Amber border `rgba(251, 146, 60, 0.3)`, text `#fdba74`.

### Knowledge Cards & Graph Inspector
- Framed in `rounded-xl` with frosted glass substrate (`rgba(255, 255, 255, 0.03)` over `#121829`).
- Features a subtle gradient edge along the top border to simulate physical overhead luminescence.
- Interactive cards feature a hover response: scale `1.01`, border shift to `rgba(99, 102, 241, 0.45)`, and an ambient radial glow following the pointer.

### Lists & Associative Rows
- Edge-to-edge interactive strips separated by ultra-faint horizontal rules (`rgba(255, 255, 255, 0.04)`).
- Hover state presents an instantaneous soft illuminated swell: `background: linear-gradient(90deg, rgba(34, 211, 238, 0.06) 0%, rgba(255, 255, 255, 0.02) 100%)`.

### Checkboxes & Toggle Switches
- **Toggle**: Miniature pill channel (`rgba(255, 255, 255, 0.1)`), thumb is a glowing white orb that transitions rightward and discharges a cyan synaptic bloom when active.
- **Checkbox**: `18px` rounded square (`rounded-md`), border `rgba(255, 255, 255, 0.2)`. Checked state floods with cyan-violet energy containing an obsidian micro-checkmark.

### Synaptic Graph Connectors (Domain-Specific)
- Dynamic Bezier splines connecting knowledge nodes with animated dash arrays and variable gradient strokes (`#22d3ee` into `#a855f7` into `#f472b6`).
- Active data transfer indicated by high-intensity glowing particles (`box-shadow: 0 0 8px #ffffff`) traversing the pathway.