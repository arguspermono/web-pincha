/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        studio: {
          bg: '#0c0d0f',
          surface: '#131519',
          elevated: '#1a1d23',
          hairline: 'rgba(255, 255, 255, 0.07)',
          text: '#eceef2',
          muted: '#8a909e',
          accent: '#e2ff54',
          draw: '#38bdf8',
          pinch: '#f43f5e',
        },
      },
    },
  },
  plugins: [],
};
