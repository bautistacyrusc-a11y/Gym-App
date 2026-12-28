import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'

/** No sideways scrolling, 44 px targets, and no accessibility violations that axe can find. */
export async function checkPage(page: Page, name: string) {
  // Otherwise a control that happens to be half under the fixed header counts as small.
  await page.evaluate(() => scrollTo(0, 0))
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  expect.soft(wide, `${name} does not scroll sideways`).toBeLessThanOrEqual(0)
  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, a[href], select, input, textarea, summary')].flatMap((el) => {
      // A checkbox is operated through its label. Points in a chart repeat the table below it.
      const box = (el.closest('label') ?? el).getBoundingClientRect()
      if (!box.width || el.closest('svg, p') || el.classList.contains('skip')) return []
      return box.width < 43.5 || box.height < 43.5
        ? [`${el.tagName} ${el.textContent || el.getAttribute('aria-label')} ${box.width}×${box.height}`]
        : []
    }),
  )
  expect.soft(small, `${name} has 44 px targets`).toEqual([])
  // Axe is typed against another release of the same page API.
  const axe = await new AxeBuilder({ page: page as never }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
  expect
    .soft(
      axe.violations.map(
        (v) =>
          `${v.id}: ${v.nodes
            .map((n) => n.target.join(' '))
            .slice(0, 3)
            .join(', ')}`,
      ),
      name,
    )
    .toEqual([])
}
