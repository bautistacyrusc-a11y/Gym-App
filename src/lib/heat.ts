/** How much a muscle was trained lately, by working sets that name it as the main muscle. */
export type Heat = 1 | 2 | 3
export const HEAT: Record<Heat, { from: number; name: string; text: string }> = {
  1: { from: 1, name: 'Trained', text: '1 to 9 sets' },
  2: { from: 10, name: 'A lot', text: '10 to 19 sets' },
  3: { from: 20, name: 'Very much', text: '20 sets or more' },
}
export const heatOf = (sets: number): Heat | null => (sets >= HEAT[3].from ? 3 : sets >= HEAT[2].from ? 2 : sets >= 1 ? 1 : null)
/** Blue, amber and red, as steps that also differ in lightness. */
export const HEAT_COLORS: Record<'dark' | 'light', Record<Heat, string>> = {
  dark: { 1: '#4f9dff', 2: '#ffc04d', 3: '#ff5a4f' },
  light: { 1: '#2f7fe6', 2: '#f0a31f', 3: '#d5332b' },
}
