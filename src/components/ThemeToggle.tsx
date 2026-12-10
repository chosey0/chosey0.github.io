import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../hooks/useTheme';
export default function ThemeToggle() {
  const { theme, toggle } = useTheme();
  return <button className="icon-button" type="button" onClick={toggle} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} aria-pressed={theme === 'dark'}>
    {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
  </button>;
}
