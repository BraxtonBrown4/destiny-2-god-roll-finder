import { createContext, useContext } from 'react';

/** Semantic colors for one appearance. Button labels use onAction across all states. */
export interface Theme {
  appearance: 'dark' | 'light';
  background: string;
  text: string;
  border: string;
  action: string;
  pressed: string;
  disabled: string;
  onAction: string;
  error: string;
}

export const DARK_THEME: Theme = {
  appearance: 'dark',
  background: '#101923',
  text: '#EEF4FA',
  border: '#94A9BE',
  action: '#80D5FF',
  pressed: '#56B5E2',
  disabled: '#8D9CAC',
  onAction: '#091824',
  error: '#FF9D9D',
};
export const LIGHT_THEME: Theme = {
  appearance: 'light',
  border: '#536478',
  background: '#F5F7FA',
  text: '#172538',
  action: '#125B82',
  pressed: '#0C405D',
  disabled: '#536478',
  onAction: '#FFFFFF',
  error: '#A32929',
};

/** Override at any subtree boundary without changing individual components. */
const themeContext = createContext<Theme>(DARK_THEME);
export { themeContext as ThemeProvider };

export function useTheme() {
  return useContext(themeContext);
}
