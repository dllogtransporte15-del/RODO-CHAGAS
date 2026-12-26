/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    './index.html',
    './*.{ts,tsx}',
    './pages/**/*.{ts,tsx,js,jsx}',
    './components/**/*.{ts,tsx,js,jsx}',
    './hooks/**/*.{ts,tsx,js,jsx}',
    './utils/**/*.{ts,tsx,js,jsx}',
    './services/**/*.{ts,tsx,js,jsx}',
    './lib/**/*.{ts,tsx,js,jsx}',
  ],
  theme: {
    extend: {
      colors: {
        primary: '#1D3B8D',
        'primary-dark': '#142B6A',
        accent: '#F16421',
        'accent-dark': '#D1541C',
        secondary: '#6B7280',
        'light-bg': '#F8FAFC',
        'light-card': '#FFFFFF',
        'dark-bg': '#0F172A',
        'dark-card': '#1E293B',
      },
    },
  },
  plugins: [],
};
