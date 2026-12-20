---
name: "Wheely"
description: "Vertical automotive and motorcycle dashboard design system built for portrait Android phones, featuring dual Dark/Light modes, elementary high-visibility colors (blue, light blue, green, yellow, red), and visor-legible typography."
---

## Overview

Wheely is an Android Auto-style vertical cockpit interface designed for portrait-mounted Android phones on motorcycles and in cars. It prioritizes instant glanceability through a helmet visor, unmistakable icon-only dock triggers, and zero-ambiguity elementary colors.

The visual personality is **Automotive Elementary**: deep tarmac-slate surfaces in Dark Mode and crisp daylight-slate surfaces in Light Mode, paired with cobalt/sky-blue navigation accents, green destination-search triggers, warm yellow shortcuts, and red stop controls.

## Colors

Wheely uses **Blue & Light Blue** as its primary identity, paired with elementary **Green**, **Yellow**, and **Red** semantic hues—no purple. Every surface pairs with high-contrast ink (`#FFFFFF`/`#E6EDF7` on dark, `#0B1220`/`#1E293B` on light).

```yaml
colors:
  light:
    primary: "#356AC3"
    on-primary: "#FFFFFF"
    primary-container: "#D6E3F7"
    on-primary-container: "#1B3B73"
    secondary: "#D49B1A"
    on-secondary: "#241B05"
    secondary-container: "#F5E8C4"
    on-secondary-container: "#423108"
    tertiary: "#2E82B5"
    on-tertiary: "#101010"
    error: "#C94A4A"
    on-error: "#FFFFFF"
    error-container: "#F5E1E1"
    on-error-container: "#6E2525"
    success: "#51A36F"
    on-success: "#0D2114"
    background: "#F4F6F9"
    on-background: "#1E293B"
    surface: "#F4F6F9"
    surface-dim: "#E5E9F0"
    surface-bright: "#FFFFFF"
    surface-container-lowest: "#EAF0F6"
    surface-container-low: "#FFFFFF"
    surface-container: "#FFFFFF"
    surface-container-high: "#EDF1F7"
    surface-container-highest: "#E1E7F0"
    on-surface: "#1E293B"
    surface-variant: "#CBD5E1"
    on-surface-variant: "#475569"
    outline: "#64748B"
    outline-variant: "#D5DDE8"
  dark:
    primary: "#60A5FA"
    on-primary: "#082042"
    primary-container: "#2563EB"
    on-primary-container: "#EFF6FF"
    secondary: "#FACC15"
    on-secondary: "#1F1600"
    secondary-container: "#854D0E"
    on-secondary-container: "#FEF9C3"
    tertiary: "#38BDF8"
    on-tertiary: "#082F49"
    error: "#F87171"
    on-error: "#450A0A"
    error-container: "#B91C1C"
    on-error-container: "#FEE2E2"
    success: "#22C55E"
    on-success: "#052E16"
    background: "#0F1419"
    on-background: "#F1F5F9"
    surface: "#0F1419"
    surface-dim: "#090D11"
    surface-bright: "#2B3542"
    surface-container-lowest: "#0A0E13"
    surface-container-low: "#161D26"
    surface-container: "#1C2430"
    surface-container-high: "#252F3E"
    surface-container-highest: "#303D4F"
    on-surface: "#F1F5F9"
    surface-variant: "#334155"
    on-surface-variant: "#CBD5E1"
    outline: "#94A3B8"
    outline-variant: "#334155"
```

## Typography

Wheely pairs **Lexend** for bold, wide-aperture headlines and button labels with **Atkinson Hyperlegible** for high-recognition UI copy through a helmet visor, and **Geist Mono** (`tabular-nums`) for ETAs, distances, and clock readouts.

```yaml
typography:
  display-lg:
    fontFamily: "Lexend"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 42px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Lexend"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Lexend"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.2px
  headline-md:
    fontFamily: "Lexend"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.15px
  title-lg:
    fontFamily: "Lexend"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Atkinson Hyperlegible"
    fontSize: 16px
    fontWeight: 700
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Atkinson Hyperlegible"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Atkinson Hyperlegible"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Atkinson Hyperlegible"
    fontSize: 14px
    fontWeight: 700
    lineHeight: 18px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Atkinson Hyperlegible"
    fontSize: 12px
    fontWeight: 700
    lineHeight: 14px
    letterSpacing: 0.2px
  mono-md:
    fontFamily: "Geist Mono"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Geist Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

The vertical portrait layout uses a **Fluid Single-Column Grid** (`390px` mobile target) with generous motorcycle-glove touch targets and a strict `4px` / `8px` spacing scale.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  page-margin: 12px
```

## Elevation & Depth

Hierarchy is communicated through **Tonal Layering** paired with `1px` `outline-variant` hairline borders rather than heavy drop shadows.

## Shapes

Consistent **Unified-Curve** geometry: containers and the buttons inside them share matching `lg` (`16px`) or `xl` (`24px`) corner radii so button curves match their enclosing dock or card container. Circular icon-only transport controls use `full` (`9999px`).

```yaml
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  split-toggle:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Icon-First Dock:** Primary dock triggers (`Ask AI` and `More`) use large, unmistakable icons without small text labels.
- **Elementary Color Semantics:** Blue/Light Blue for primary actions & active routes, Green for "Where to?" destination search & phone calls, Yellow for Home/ETA highlights, Red for Stop navigation.

## Components

Component implementations live as individual HTML sticker sheet files in `components/`.
