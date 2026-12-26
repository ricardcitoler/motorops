import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { login } from './login';

/** What infra/backup.sh publishes; `null` leaves it as it was. In a separate process, like teardown.ts. */
const publish = (data: object | null, before?: string) =>
  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `import { createPrismaClient } from '@motorops/db';
const prisma = createPrismaClient();
const [data, before] = JSON.parse(process.argv[1]);
const old = await prisma.backupStatus.findUnique({ where: { id: 1 }, omit: { lastSize: true } });
if (data) await prisma.backupStatus.upsert({ where: { id: 1 }, create: data, update: data });
else if (before) await prisma.backupStatus.update({ where: { id: 1 }, data: before });
else await prisma.backupStatus.deleteMany();
console.log(JSON.stringify(old));
await prisma.$disconnect();`,
      JSON.stringify([data, before ? JSON.parse(before) : null]),
    ],
    { encoding: 'utf8', cwd: __dirname },
  );

test('Settings offers a button for the backup folder where it works, and the exact steps where it does not', async ({ page }) => {
  const program = 'C:\\MotorOps de prueba';
  const before = publish({ lastOkAt: new Date(), folder: null, program, button: false });
  try {
    await login(page, 'admin@norte.motorops.test');
    await page.goto('/ajustes');
    const section = page.locator('#copias');
    const button = section.getByRole('link', { name: 'Elegir carpeta' });
    await expect(section.getByText(program)).toBeVisible();
    await expect(section.getByRole('button', { name: 'Copiar la ruta' })).toBeVisible();
    await expect(button).toHaveCount(0);

    publish({ button: true });
    await page.reload();
    await expect(button).toHaveAttribute('href', 'motorops-backups:choose');
    await expect(section.getByText(program)).toBeHidden();
    await section.getByText('¿No se abre nada?').click();
    await expect(section.getByText(program)).toBeVisible();

    // Once chosen in the Windows dialog, the page finds out by itself.
    await button.click();
    await expect(section.getByRole('status')).toContainText('Elige la carpeta en la ventana de Windows');
    publish({ folder: 'E:/Copias de prueba' });
    await expect(section.getByRole('definition').filter({ hasText: 'E:/Copias de prueba' })).toBeVisible();
    await expect(section.getByRole('link', { name: 'Cambiar de carpeta' })).toBeVisible();
  } finally {
    publish(null, before);
  }
});
