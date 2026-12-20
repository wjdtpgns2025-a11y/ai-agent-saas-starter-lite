import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Brand palette — swap these to re-skin the whole kit.
        brand: {
          50: '#eef4ff',
          100: '#dce7ff',
          200: '#b9cfff',
          300: '#8aaeff',
          400: '#5a86fb',
          500: '#3563f0',
          600: '#2148d8',
          700: '#1a37ad',
          800: '#172f89',
          900: '#162b6e',
        },
        ink: {
          950: '#070a12',
          900: '#0b0f1a',
          850: '#101523',
          800: '#141a2b',
          700: '#1d2438',
          600: '#2a334c',
          500: '#3a4563',
        },
      },
      fontFamily: {
        sans: [
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          '"Helvetica Neue"',
          'Arial',
          '"Noto Sans"',
          'sans-serif',
        ],
        mono: [
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          '"Liberation Mono"',
          '"Courier New"',
          'monospace',
        ],
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(4px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'pulse-dot': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.35' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 0.25s ease-out both',
        'pulse-dot': 'pulse-dot 1s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};

export default config;
