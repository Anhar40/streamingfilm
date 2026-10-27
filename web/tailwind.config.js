/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        bg: '#080808',
        surface: '#111111',
        surfaceHover: '#1a1a1a',
        panel: '#141414',
        border: '#292929',
        accent: '#e50914',
        accentHover: '#ff1a25',
        live: '#e50914',
        gold: '#f5c518',
        textPrimary: '#f7f7f7',
        textSecondary: '#a3a3a3',
        textTertiary: '#8c8c8c',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        cinema: '0 24px 80px rgba(0, 0, 0, 0.55)',
        lift: '0 18px 38px rgba(0, 0, 0, 0.38)',
        glow: '0 0 0 1px rgba(229, 9, 20, 0.16), 0 14px 40px rgba(229, 9, 20, 0.12)',
      },
      backgroundImage: {
        'hero-fade': 'linear-gradient(90deg, rgba(8,8,8,0.98) 0%, rgba(8,8,8,0.72) 45%, rgba(8,8,8,0.18) 100%)',
        'hero-bottom': 'linear-gradient(0deg, #080808 0%, rgba(8,8,8,0.1) 52%, transparent 100%)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-700px 0' },
          '100%': { backgroundPosition: '700px 0' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.45s ease-out both',
        'fade-in': 'fade-in 0.35s ease-out both',
        shimmer: 'shimmer 1.8s linear infinite',
      },
    },
  },
  plugins: [],
}
