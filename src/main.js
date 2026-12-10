import './styles.css';
import { initBallisticsLab } from './simulator.js';

const THEME_STORAGE_KEY = 'ballistics-theme';

function readSavedTheme() {
  try {
    const val = window.localStorage.getItem(THEME_STORAGE_KEY);
    return val === 'light' ? 'light' : 'dark';
  } catch (_) {
    return 'dark';
  }
}

function writeSavedTheme(theme) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme === 'light' ? 'light' : 'dark');
  } catch (_) {}
}

function applyTheme(theme) {
  const isLight = theme === 'light';
  document.documentElement.classList.toggle('light', isLight);

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', isLight ? '#f1f5f9' : '#0b0f17');

  const btnTheme = document.getElementById('btn-theme');
  if (btnTheme) {
    btnTheme.textContent = isLight ? 'Dark Mode' : 'Light Mode';
    btnTheme.setAttribute('aria-pressed', isLight ? 'true' : 'false');
  }
}

let currentTheme = readSavedTheme();
applyTheme(currentTheme);

initBallisticsLab();

const btnTheme = document.getElementById('btn-theme');
if (btnTheme) {
  btnTheme.addEventListener('click', function () {
    currentTheme = currentTheme === 'light' ? 'dark' : 'light';
    applyTheme(currentTheme);
    writeSavedTheme(currentTheme);
    window.dispatchEvent(new Event('themechange'));
  });
}
