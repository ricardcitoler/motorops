import { expect, test } from '@playwright/test';
import { login } from './login.js';

// The seed fills three weeks with short jobs one after another, and may leave some open on the last day.
test('in the day view no job covers another one or goes past the grid', async ({ page }) => {
  await login(page, 'admin@norte.motorops.test');
  let seen = 0;
  for (let back = 0; back < 7; back++) {
    const day = new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);
    await page.goto(`/planificacion?fecha=${day}`);
    await expect(page.getByText(/imputado$/).first()).toBeVisible();
    const { jobs, problems } = await page.evaluate(() => {
      const all = [...document.querySelectorAll<HTMLElement>('[data-slot="job"]')].filter((job) => job.offsetParent);
      const problems = all.flatMap((job) => {
        const box = job.getBoundingClientRect();
        const column = job.parentElement!;
        const covered = all.some((other) => other !== job && other.parentElement === column && other.getBoundingClientRect().top < box.bottom && box.top < other.getBoundingClientRect().bottom);
        const cut = job.scrollHeight > job.clientHeight + 1;
        const outside = box.bottom > column.getBoundingClientRect().bottom + 1;
        return covered || cut || outside ? [`${job.title}: ${JSON.stringify({ covered, cut, outside })}`] : [];
      });
      return { jobs: all.length, problems };
    });
    expect(problems, day).toEqual([]);
    seen += jobs;
  }
  expect(seen).toBeGreaterThan(0);
});
