import animate from 'tailwindcss-animate';

/** @type {import('tailwindcss').Config} */
// Ported from StratEdge. Mirrors src/ported/stratedge/design/tokens.js so a Tailwind class and an inline style resolve
// to the same value. Colours point at the CSS custom properties in index.css,
// which means a token change lands everywhere without touching this file.
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas:  'var(--bg-canvas)',
        sunken:  'var(--bg-sunken)',
        surface: 'var(--bg-surface)',
        raised:  'var(--bg-raised)',
        overlay: 'var(--bg-overlay)',

        ink: {
          primary:    'var(--text-primary)',
          secondary:  'var(--text-secondary)',
          tertiary:   'var(--text-tertiary)',
          quaternary: 'var(--text-quaternary)',
        },

        teal:    { light: '#62DAC2', DEFAULT: '#1FC1A1', deep: '#18957C' },
        amber:   { light: '#EDC35A', DEFAULT: '#E5A22E', deep: '#B45309' },
        violet:  { light: '#C1B1F1', DEFAULT: '#997BE0', deep: '#6D28D9' },
        emerald: { light: '#5CCCA3', DEFAULT: '#2FB186', deep: '#047857' },
        blue:    { light: '#7BADEA', DEFAULT: '#5C8FE0', deep: '#1D4ED8' },
        rose:    { light: '#EB8484', DEFAULT: '#DE5E5E', deep: '#B91C1C' },

        // shadcn/ui tokens (components in src/components/ui). Values are set in
        // index.css: the dark app theme on :root, the cream feed theme on .hype.
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        border:     'hsl(var(--border))',
        input:      'hsl(var(--input))',
        ring:       'hsl(var(--ring))',
        card:        { DEFAULT: 'hsl(var(--card))',        foreground: 'hsl(var(--card-foreground))' },
        popover:     { DEFAULT: 'hsl(var(--popover))',     foreground: 'hsl(var(--popover-foreground))' },
        primary:     { DEFAULT: 'hsl(var(--primary))',     foreground: 'hsl(var(--primary-foreground))' },
        secondary:   { DEFAULT: 'hsl(var(--secondary))',   foreground: 'hsl(var(--secondary-foreground))' },
        muted:       { DEFAULT: 'hsl(var(--muted))',       foreground: 'hsl(var(--muted-foreground))' },
        accent:      { DEFAULT: 'hsl(var(--accent))',      foreground: 'hsl(var(--accent-foreground))' },
        destructive: { DEFAULT: 'hsl(var(--destructive))', foreground: 'hsl(var(--destructive-foreground))' },

        // Pastel blocks used by the feed (after the HypeWire reference).
        pastel: { lavender: '#B9B0F7', yellow: '#F9DC5C', pink: '#F5A9C8', mint: '#C9F2A7', sky: '#B5DAF7', clay: '#E0764F' },

        // Retained so any not-yet-migrated page keeps compiling.
        'teal-brand':  '#1FC1A1',
        'amber-brand': '#E5A22E',
        'navy-base':   'var(--bg-canvas)',
        'navy-card':   'var(--bg-surface)',
        'navy-hover':  'var(--bg-raised)',
        'navy-border': 'var(--border-subtle)',
      },

      borderColor: {
        subtle:  'var(--border-subtle)',
        DEFAULT: 'var(--border-default)',
        strong:  'var(--border-strong)',
      },

      fontFamily: {
        serif: ['"Instrument Serif"', 'ui-serif', 'Georgia', 'serif'],
        sans:  ['"DM Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Oswald"', '"Arial Narrow"', 'ui-sans-serif', 'sans-serif'],
        headline: ['"Playfair Display"', 'Georgia', 'ui-serif', 'serif'],
        body: ['"Newsreader"', 'Georgia', 'ui-serif', 'serif'],
        mono:  ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },

      fontSize: {
        xs:    ['11px', { lineHeight: '1.45' }],
        sm:    ['12px', { lineHeight: '1.45' }],
        base:  ['13px', { lineHeight: '1.55' }],
        md:    ['14px', { lineHeight: '1.55' }],
        lg:    ['16px', { lineHeight: '1.5'  }],
        xl:    ['20px', { lineHeight: '1.25', letterSpacing: '-0.01em' }],
        '2xl': ['26px', { lineHeight: '1.2',  letterSpacing: '-0.02em' }],
        '3xl': ['34px', { lineHeight: '1.15', letterSpacing: '-0.02em' }],
        '4xl': ['44px', { lineHeight: '1',    letterSpacing: '-0.02em' }],
      },

      letterSpacing: {
        tight: '-0.02em',
        wide:  '0.04em',
        wider: '0.10em',
      },

      spacing: {
        xs: '4px', sm: '8px', md: '12px', lg: '20px',
        xl: '24px', '2xl': '32px', '3xl': '48px',
      },

      borderRadius: {
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        xl: 'var(--radius-xl)',
      },

      boxShadow: {
        e1: 'var(--shadow-e1)',
        e2: 'var(--shadow-e2)',
        e3: 'var(--shadow-e3)',
      },

      transitionTimingFunction: {
        standard: 'cubic-bezier(0.22, 0.61, 0.36, 1)',
        enter:    'cubic-bezier(0.16, 1, 0.30, 1)',
      },

      maxWidth: { content: '1240px' },

      animation: {
        'breathe-in':  'breatheIn 4s ease-in-out',
        'breathe-out': 'breatheOut 4s ease-in-out',
        'pulse-slow':  'pulse 4s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'fade-in':     'fadeIn 420ms cubic-bezier(0.16, 1, 0.30, 1)',
        'slide-up':    'slideUp 420ms cubic-bezier(0.16, 1, 0.30, 1)',
        'shimmer':     'shimmer 2s linear infinite',
      },

      keyframes: {
        breatheIn: {
          '0%':   { transform: 'scale(1)',   opacity: '0.7' },
          '100%': { transform: 'scale(1.4)', opacity: '1' },
        },
        breatheOut: {
          '0%':   { transform: 'scale(1.4)', opacity: '1' },
          '100%': { transform: 'scale(1)',   opacity: '0.7' },
        },
        fadeIn: {
          '0%':   { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%':   { transform: 'translateY(12px)', opacity: '0' },
          '100%': { transform: 'translateY(0)',    opacity: '1' },
        },
        shimmer: {
          '0%':   { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
      },
    },
  },
  plugins: [animate],
}
