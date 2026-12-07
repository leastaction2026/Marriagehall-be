/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'Manrope', 'system-ui', 'sans-serif'],
        display: ['Manrope', 'Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        navy: {
          950: '#090F1D',
          900: '#0F172A',
          800: '#162038',
          700: '#1E293B',
        },
        ivory: {
          50: '#FDFCFA',
          100: '#FAF8F5',
          200: '#F2EDE3',
          300: '#E5DEC9',
        },
        gold: {
          400: '#D4AF37',
          500: '#C59B43',
          600: '#A67F2E',
          50: '#FBF7EC',
          100: '#F5ECCF',
        },
      },
      boxShadow: {
        card: '0 1px 3px rgba(15, 23, 42, 0.05), 0 6px 20px rgba(15, 23, 42, 0.04)',
        elevated: '0 10px 30px rgba(15, 23, 42, 0.10)',
      },
    },
  },
  plugins: [],
};
