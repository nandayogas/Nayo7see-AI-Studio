/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        base: '#F5F3F1', cream: '#FFF9F4', peach: '#F9E8DC', line: '#E8B48E',
        accent: '#F28A35', editor: '#252C33', runtime: '#1B222B',
        ink: '#202734', sub: '#697384', ok: '#22B573', err: '#E05252', warn: '#E9A23B',
        magenta: '#E91E9C', violet: '#7C3AED',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      boxShadow: { glass: '0 18px 45px -18px rgba(180,110,50,.35)', soft: '0 8px 28px -12px rgba(180,110,50,.30)' },
    },
  },
  plugins: [],
};
