/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#070C1C',
          900: '#0B132B',
          800: '#131F42',
          700: '#1C2D5A',
        },
        mint: {
          400: '#00F5D4',
          500: '#00D2B4',
        }
      }
    },
  },
  plugins: [],
}
