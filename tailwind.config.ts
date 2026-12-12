import type { Config } from 'tailwindcss';

/**
 * OneTake 디자인 시스템 — 키네틱 다크 & 네온 시안/에메랄드 (모바일 Pi Browser 최적화)
 *  - 하이브리드 톤: 다크 테크(Physical AI / SoloHost) + 클린 라이트 카드 가독성 조화
 */
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: { DEFAULT: '#0B0F17', card: '#121826', soft: '#1A2234', line: '#242F47' },
        ink: { DEFAULT: '#F8FAFC', soft: '#CBD5E1', mute: '#94A3B8' },
        cyan: { DEFAULT: '#06B6D4', bright: '#22D3EE', soft: '#083344' },
        emerald: { DEFAULT: '#10B981', bright: '#34D399', soft: '#064E3B' },
        amber: { DEFAULT: '#F59E0B', soft: '#451A03' },
        rose: { DEFAULT: '#F43F5E', soft: '#4C0519' },
        pi: { DEFAULT: '#F59E0B', purple: '#7C3AED', gold: '#FBBF24' },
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
