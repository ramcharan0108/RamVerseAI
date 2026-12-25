/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['"Space Grotesk"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        nova: {
          bg: '#030712',
          surface: '#0a1120',
          panel: '#0f172a',
          cyan: '#22d3ee',
          blue: '#3b82f6',
          indigo: '#6366f1',
          violet: '#8b5cf6',
          emerald: '#10b981',
          amber: '#f59e0b',
          rose: '#f43f5e',
        },
      },
      boxShadow: {
        'glow-cyan': '0 0 24px -4px rgba(34, 211, 238, 0.35)',
        'glow-cyan-lg': '0 0 48px -6px rgba(34, 211, 238, 0.45)',
        'glow-indigo': '0 0 24px -4px rgba(99, 102, 241, 0.35)',
      },
      animation: {
        'spin-slow': 'spin 18s linear infinite',
        'spin-reverse-slow': 'spin 24s linear infinite reverse',
        'pulse-soft': 'pulse 3.5s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
    },
  },
  plugins: [],
};
