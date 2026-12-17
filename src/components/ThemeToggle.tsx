import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../hooks/useTheme';
export default function ThemeToggle() {
  const { theme, toggle } = useTheme();
  return <button className="icon-button" type="button" onClick={toggle} aria-label={theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'} aria-pressed={theme === 'dark'}>
    {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
  </button>;
}
