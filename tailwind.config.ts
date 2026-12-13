import type { Config } from 'tailwindcss';

/**
 * OneTake 디자인 시스템 — 밝은 생활 밀착형 라이트 테마 (모바일 Pi Browser 최적화)
 */
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: { DEFAULT: '#F5F7FA', card: '#FFFFFF', soft: '#EEF2F6', line: '#E2E8F0' },
        ink: { DEFAULT: '#0F172A', soft: '#334155', mute: '#64748B' },
        pi: { DEFAULT: '#D97706', purple: '#7C3AED', gold: '#F59E0B' },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Pretendard', '-apple-system', 'BlinkMacSystemFont', 'Apple SD Gothic Neo', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      keyframes: {
        rise: { '0%': { opacity: '0', transform: 'translateY(8px)' }, '100%': { opacity: '1', transform: 'translateY(0)' } },
        pulseGlow: { '0%,100%': { opacity: '1' }, '50%': { opacity: '0.55' } },
      },
      animation: {
        rise: 'rise .3s cubic-bezier(.2,.8,.2,1) both',
        pulseGlow: 'pulseGlow 1.6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};

export default config;
