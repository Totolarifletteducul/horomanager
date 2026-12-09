// Mode clair / sombre. Par défaut : celui du système. Le choix est retenu.
import { ref } from 'vue'

export type Theme = 'clair' | 'sombre'
const CLE = 'horo_theme'

function themeInitial(): Theme {
  try {
    const garde = localStorage.getItem(CLE)
    if (garde === 'clair' || garde === 'sombre') return garde
  } catch {
    // stockage indisponible
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'sombre' : 'clair'
}

export const theme = ref<Theme>(themeInitial())

export function appliquerTheme(): void {
  document.documentElement.dataset.theme = theme.value
}

export function basculerTheme(): void {
  theme.value = theme.value === 'sombre' ? 'clair' : 'sombre'
  try {
    localStorage.setItem(CLE, theme.value)
  } catch {
    // stockage indisponible
  }
  appliquerTheme()
}
