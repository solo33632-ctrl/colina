import type { Config } from 'tailwindcss';

// The admin palette is semantic: every colour below resolves through a CSS
// variable defined in `app/globals.css`. The values are the exact light hex
// values the panel shipped with, which is why the generated utilities still
// read `bg-white`, `text-stone-700`, `brand-…`.
//
// `overlay` is the modal scrim. `chart` is the Insights-only palette,
// contrast-checked separately from the UI palette.
const config: Config = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    '../../packages/ui/src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        white: 'rgb(var(--surface-card) / <alpha-value>)',
        overlay: 'rgb(var(--overlay) / <alpha-value>)',
        stone: {
          50: 'rgb(var(--surface-page) / <alpha-value>)',
          100: 'rgb(var(--surface-subtle) / <alpha-value>)',
          200: 'rgb(var(--border-default) / <alpha-value>)',
          300: 'rgb(var(--border-strong) / <alpha-value>)',
          400: 'rgb(var(--text-faint) / <alpha-value>)',
          500: 'rgb(var(--text-muted) / <alpha-value>)',
          600: 'rgb(var(--text-secondary) / <alpha-value>)',
          700: 'rgb(var(--text-normal) / <alpha-value>)',
          800: 'rgb(var(--text-strong) / <alpha-value>)',
          900: 'rgb(var(--text-heading) / <alpha-value>)',
          950: 'rgb(var(--text-black) / <alpha-value>)',
        },
        brand: {
          50: 'rgb(var(--brand-50) / <alpha-value>)',
          100: 'rgb(var(--brand-100) / <alpha-value>)',
          200: 'rgb(var(--brand-200) / <alpha-value>)',
          300: 'rgb(var(--brand-300) / <alpha-value>)',
          400: 'rgb(var(--brand-400) / <alpha-value>)',
          500: 'rgb(var(--brand-500) / <alpha-value>)',
          600: 'rgb(var(--brand-600) / <alpha-value>)',
          700: 'rgb(var(--brand-700) / <alpha-value>)',
          800: 'rgb(var(--brand-800) / <alpha-value>)',
          900: 'rgb(var(--brand-900) / <alpha-value>)',
          950: 'rgb(var(--brand-950) / <alpha-value>)',
        },
        red: {
          50: 'rgb(var(--status-danger-bg) / <alpha-value>)',
          300: 'rgb(var(--status-danger-border) / <alpha-value>)',
          600: 'rgb(var(--status-danger-ring) / <alpha-value>)',
          700: 'rgb(var(--status-danger-text) / <alpha-value>)',
          800: 'rgb(var(--status-danger-hover) / <alpha-value>)',
        },
        amber: {
          50: 'rgb(var(--status-warning-bg) / <alpha-value>)',
          200: 'rgb(var(--status-warning-border-soft) / <alpha-value>)',
          300: 'rgb(var(--status-warning-border) / <alpha-value>)',
          500: 'rgb(var(--status-warning-accent) / <alpha-value>)',
          800: 'rgb(var(--status-warning-text-strong) / <alpha-value>)',
          900: 'rgb(var(--status-warning-text) / <alpha-value>)',
        },
        green: {
          700: 'rgb(var(--status-success-text) / <alpha-value>)',
        },
        chart: {
          grid: 'rgb(var(--chart-grid) / <alpha-value>)',
          'grid-muted': 'rgb(var(--chart-grid-muted) / <alpha-value>)',
          axis: 'rgb(var(--chart-axis) / <alpha-value>)',
          previous: 'rgb(var(--chart-previous) / <alpha-value>)',
          'brand-line': 'rgb(var(--chart-brand-line) / <alpha-value>)',
          'brand-area': 'rgb(var(--chart-brand-area) / <alpha-value>)',
          'section-home': 'rgb(var(--chart-section-home) / <alpha-value>)',
          'section-machines':
            'rgb(var(--chart-section-machines) / <alpha-value>)',
          'section-categories':
            'rgb(var(--chart-section-categories) / <alpha-value>)',
          'section-maintenance':
            'rgb(var(--chart-section-maintenance) / <alpha-value>)',
          'section-contact':
            'rgb(var(--chart-section-contact) / <alpha-value>)',
          'section-other': 'rgb(var(--chart-section-other) / <alpha-value>)',
          'locale-ar': 'rgb(var(--chart-locale-ar) / <alpha-value>)',
          'locale-en': 'rgb(var(--chart-locale-en) / <alpha-value>)',
          'security-rate': 'rgb(var(--chart-security-rate) / <alpha-value>)',
          'security-honeypot':
            'rgb(var(--chart-security-honeypot) / <alpha-value>)',
          'security-login': 'rgb(var(--chart-security-login) / <alpha-value>)',
          'pattern-ink': 'rgb(var(--chart-pattern-ink) / <alpha-value>)',
        },
      },
      fontFamily: {
        // Latin-first (admin is English-only in Phase 3).
        sans: [
          'var(--font-latin)',
          'var(--font-arabic)',
          'ui-sans-serif',
          'system-ui',
          'sans-serif',
        ],
        // Arabic-first (unused while the admin stays English-only).
        arabic: [
          'var(--font-arabic)',
          'var(--font-latin)',
          'ui-sans-serif',
          'system-ui',
          'sans-serif',
        ],
      },
      borderRadius: {
        // Stage 6a shell: 24px cards, 16px nested boxes.
        card: '1.5rem',
        panel: '1rem',
      },
      boxShadow: {
        // Soft layered shadows: a tight contact shadow plus a wide, very
        // light ambient one. They replace the old single `shadow-sm`.
        soft: '0 1px 2px 0 rgb(41 37 36 / 0.04), 0 10px 24px -16px rgb(41 37 36 / 0.16)',
        card: '0 1px 2px 0 rgb(41 37 36 / 0.04), 0 18px 40px -24px rgb(41 37 36 / 0.18)',
        'card-hover':
          '0 2px 4px 0 rgb(41 37 36 / 0.05), 0 24px 48px -24px rgb(41 37 36 / 0.22)',
        dialog: '0 24px 80px -24px rgb(41 37 36 / 0.35)',
      },
    },
  },
  plugins: [],
};

export default config;
