/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./src/**/*.{astro,html,js,ts,tsx,md,mdx}'],
  theme: {
    extend: {
      colors: {
        canvas: 'var(--bg)', surface: 'var(--surface)',
        ink: 'var(--text)', muted: 'var(--muted)',
        accent: 'var(--accent)', border: 'var(--border)',
      },
      fontFamily: {
        sans: ['Pretendard', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
    },
  },
};
