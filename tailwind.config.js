/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        base: 'rgb(var(--c-base) / <alpha-value>)', cream: 'rgb(var(--c-cream) / <alpha-value>)',
        peach: 'rgb(var(--c-peach) / <alpha-value>)', line: 'rgb(var(--c-line) / <alpha-value>)',
        accent: 'rgb(var(--c-accent) / <alpha-value>)', editor: '#1B1030', runtime: '#150A28',
        ink: 'rgb(var(--c-ink) / <alpha-value>)', sub: 'rgb(var(--c-sub) / <alpha-value>)',
        ok: '#22B573', err: '#E05252', warn: '#E9A23B',
        magenta: '#E91E9C', violet: '#7C3AED',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      boxShadow: { glass: 'var(--shadow-glass)', soft: 'var(--shadow-soft)' },
    },
  },
  plugins: [],
};
