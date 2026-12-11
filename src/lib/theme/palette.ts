export interface ThemePalette {
  isLight: boolean;
  bg: string;
  canvasBg: string;
  xrayBg: string;
  border: string;
  fg: string;
  muted: string;
  primary: string;
  accent: string;
  amber: string;
  success: string;
  warning: string;
  error: string;
  gridLine: string;
  rulerLine: string;
  hudBg: string;
  gunDark: string;
  gunMid: string;
  gunLight: string;
  gunRim: string;
  gunShadow: string;
  wood: string;
  woodLight: string;
  woodDark: string;
  polymer: string;
  polymerLight: string;
  oliveDrab: string;
  steelSilver: string;
  steelBright: string;
  steelDark: string;
  brass: string;
  brassLight: string;
  brassDark: string;
  copper: string;
  copperLight: string;
  hullRed: string;
  hullRedLight: string;
  hatchStroke: string;
  cyanGlow: string;
  waterBlue: string;
  steamCyan: string;
  canShell: string;
  baffleSteel: string;
  wipeRubber: string;
}

export function getThemePalette(): ThemePalette {
  const root = document.documentElement;
  const styles = getComputedStyle(root);
  const isLight = root.classList.contains('light');
  const readVar = (name: string, fallback: string): string => {
    const v = styles.getPropertyValue(name);
    return v && v.trim() ? v.trim() : fallback;
  };

  return {
    isLight,
    bg: readVar('--card', isLight ? '#f8fafc' : '#11161d'),
    canvasBg: readVar('--card', isLight ? '#f8fafc' : '#0f141c'),
    xrayBg: isLight ? '#f1f5f9' : '#0b1017',
    border: readVar('--card-border', isLight ? '#cbd5e1' : '#26303d'),
    fg: readVar('--foreground', isLight ? '#0f172a' : '#e2e8f0'),
    muted: readVar('--muted-foreground', isLight ? '#475569' : '#94a3b8'),
    primary: readVar('--primary', isLight ? '#0284c7' : '#38bdf8'),
    accent: readVar('--accent', '#f59e0b'),
    amber: readVar('--warning', '#f59e0b'),
    success: readVar('--success', isLight ? '#15803d' : '#22c55e'),
    warning: readVar('--warning', '#f59e0b'),
    error: readVar('--error', isLight ? '#dc2626' : '#ef4444'),
    gridLine: isLight ? 'rgba(15, 23, 42, 0.07)' : 'rgba(226, 232, 240, 0.06)',
    rulerLine: isLight ? 'rgba(15, 23, 42, 0.18)' : 'rgba(226, 232, 240, 0.18)',
    hudBg: isLight ? 'rgba(255, 255, 255, 0.82)' : 'rgba(15, 23, 42, 0.76)',
    gunDark: isLight ? '#1e293b' : '#1f2937',
    gunMid: isLight ? '#334155' : '#334155',
    gunLight: isLight ? '#475569' : '#4b5a6c',
    gunRim: isLight ? 'rgba(255, 255, 255, 0.32)' : 'rgba(226, 232, 240, 0.22)',
    gunShadow: isLight ? 'rgba(15, 23, 42, 0.28)' : 'rgba(2, 6, 23, 0.58)',
    wood: isLight ? '#7c3f1d' : '#854d27',
    woodLight: isLight ? '#a1582d' : '#a86538',
    woodDark: isLight ? '#5c2d14' : '#5e3418',
    polymer: isLight ? '#273140' : '#28313e',
    polymerLight: isLight ? '#3b485c' : '#3d495b',
    oliveDrab: isLight ? '#434f3c' : '#4a5743',
    steelSilver: isLight ? '#94a3b8' : '#a1b0c2',
    steelBright: isLight ? '#cbd5e1' : '#d8e1ec',
    steelDark: isLight ? '#475569' : '#526275',
    brass: '#d9a32a',
    brassLight: '#f4cf6a',
    brassDark: '#8c6212',
    copper: '#c87544',
    copperLight: '#e8a272',
    hullRed: '#b91c1c',
    hullRedLight: '#ef4444',
    hatchStroke: isLight ? 'rgba(15, 23, 42, 0.16)' : 'rgba(148, 163, 184, 0.18)',
    cyanGlow: isLight ? '#0284c7' : '#38bdf8',
    waterBlue: isLight ? 'rgba(14, 165, 233, 0.34)' : 'rgba(56, 189, 248, 0.28)',
    steamCyan: isLight ? 'rgba(14, 165, 233, 0.35)' : 'rgba(186, 230, 253, 0.52)',
    canShell: isLight ? 'rgba(51, 65, 85, 0.82)' : 'rgba(71, 85, 105, 0.75)',
    baffleSteel: isLight ? '#64748b' : '#94a3b8',
    wipeRubber: '#111827'
  };
}
