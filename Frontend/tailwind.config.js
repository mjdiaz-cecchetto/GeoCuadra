/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/**/*.{html,ts}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        brand: {
          ink: '#141326',
          indigo: '#5E5CE6',
          coral: '#FF3B5C',
          surface: '#F8F7FC',
          canvas: '#F4F3FA',
        },
      },
    },
  },
  plugins: [],
};
