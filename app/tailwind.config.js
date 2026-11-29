export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        primary: 'rgb(var(--c-primary) / <alpha-value>)',
        accent: 'rgb(var(--t-500) / <alpha-value>)',
        accentdark: 'rgb(var(--t-600) / <alpha-value>)',
        teal: {
        50: 'rgb(var(--t-50) / <alpha-value>)',
        100: 'rgb(var(--t-100) / <alpha-value>)',
        200: 'rgb(var(--t-200) / <alpha-value>)',
        300: 'rgb(var(--t-300) / <alpha-value>)',
        400: 'rgb(var(--t-400) / <alpha-value>)',
        500: 'rgb(var(--t-500) / <alpha-value>)',
        600: 'rgb(var(--t-600) / <alpha-value>)',
        700: 'rgb(var(--t-700) / <alpha-value>)',
        800: 'rgb(var(--t-800) / <alpha-value>)',
        900: 'rgb(var(--t-900) / <alpha-value>)',
        },
        card: 'rgb(var(--c-card) / <alpha-value>)',
        line: 'rgb(var(--c-line) / <alpha-value>)',
      },
    },
  },
  plugins: [],
};
