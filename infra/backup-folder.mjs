// Chooses the backup folder (docs/adr/0023): `pnpm backup:folder [folder]` or double click on "Elegir carpeta de copias.cmd".
// Without a folder, it opens the Windows dialog to choose it. It stores it in .env, moves the existing backups there and makes one to
// check that it works; if not, it keeps the previous folder. It deletes nothing.
// The first time it also registers the link motorops-backups:, which is what the button in Settings opens; `--connect` does only that.
import { spawnSync } from 'node:child_process';
import { copyFileSync, constants, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';

const root = resolve(import.meta.dirname, '..');
const envFile = join(root, '.env');
/** The person running it reads this: in Spanish on a Spanish or Catalan system, in English elsewhere. */
const say = (en, es) => (/^(es|ca)/.test(Intl.DateTimeFormat().resolvedOptions().locale) ? es : en);

/** The .env with one variable changed and everything else the same. */
export function withValue(env, name, value) {
  const line = `${name}='${value}'`;
  if (new RegExp(`^${name}=`, 'm').test(env)) return env.replace(new RegExp(`^${name}=[^\\r\\n]*`, 'gm'), () => line);
  return `${env}${env && !env.endsWith('\n') ? '\n' : ''}${line}\n`;
}

/** What is written to .env, or the reason why that folder is not valid. */
export function cleanFolder(folder) {
  if (/['\r\n]/.test(folder)) throw new Error(say('The folder\'s path cannot have single quotes. Rename it or choose another one.', 'La ruta de la carpeta no puede llevar comillas simples (\'). Cámbiale el nombre o elige otra.'));
  if (/^[\\/]{2}/.test(folder)) throw new Error(say('A network folder does not work: Docker cannot write to it. Choose one on a disk of this computer.', 'Una carpeta de red no sirve: Docker no puede escribir en ella. Elige una de un disco de este equipo.'));
  return process.platform === 'win32' ? folder.replaceAll('\\', '/') : folder;
}

function ask() {
  if (process.platform !== 'win32') throw new Error(say('Name the folder: pnpm backup:folder /path/to/the/folder', 'Di la carpeta: pnpm backup:folder /ruta/de/la/carpeta'));
  const script = `[Console]::OutputEncoding = [Text.Encoding]::UTF8
    Add-Type -AssemblyName System.Windows.Forms
    $d = New-Object System.Windows.Forms.FolderBrowserDialog
    $d.Description = '${say('Choose where to keep the MotorOps backups. Better on another disk or in a folder that is copied to the cloud by itself.', 'Elige dónde guardar las copias de seguridad de MotorOps. Mejor en otro disco o en una carpeta que se copie sola a la nube.')}'
    $top = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true }
    if ($d.ShowDialog($top) -eq 'OK') { $d.SelectedPath }`;
  // Encoded: that way accented characters reach PowerShell intact.
  const res = spawnSync('powershell', ['-NoProfile', '-STA', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { encoding: 'utf8' });
  if (res.status !== 0) throw new Error(say('The window to choose the folder could not be opened. Type it yourself: pnpm backup:folder "D:/backups"', 'No se ha podido abrir la ventana para elegir la carpeta. Escríbela tú: pnpm backup:folder "D:/copias"'));
  return res.stdout.trim();
}

const compose = (...args) =>
  spawnSync('docker', ['compose', '-f', 'infra/docker-compose.yml', '-f', 'infra/docker-compose.app.yml', '--env-file', '.env', ...args], { cwd: root, encoding: 'utf8' });

/**
 * Registers the link for this Windows user. Any page could open it, so the command is fixed and ignores what the link says (no %1):
 * all it can do is show the dialog, where the person chooses or cancels.
 */
export function registryEntries(cmdFile, scheme = 'motorops-backups') {
  const key = `HKCU\\Software\\Classes\\${scheme}`;
  return [
    [key, '/ve', '/d', 'URL:MotorOps'],
    [key, '/v', 'URL Protocol', '/d', ''],
    [`${key}\\shell\\open`, '/v', 'FriendlyAppName', '/d', 'MotorOps'],
    [`${key}\\shell\\open\\command`, '/ve', '/d', `cmd.exe /d /c ""${cmdFile}""`],
  ];
}

function connect() {
  if (process.platform !== 'win32') return;
  for (const [key, ...value] of registryEntries(join(root, 'Elegir carpeta de copias.cmd'))) {
    // Without the button it can still be chosen: it is not a reason to stop.
    if (spawnSync('reg', ['add', key, ...value, '/f']).status !== 0) return console.error(say('The button in Settings could not be connected.', 'No se ha podido conectar el botón de Ajustes.'));
  }
  const env = readFileSync(envFile, 'utf8');
  if (parseEnv(env).BACKUP_BUTTON === '1') return;
  writeFileSync(envFile, withValue(env, 'BACKUP_BUTTON', '1'));
  if (running()) compose('up', '-d', '--no-deps', 'backup');
  console.log(say('From now on the folder can also be chosen with the button in Settings › Backups.', 'Desde ahora la carpeta también se elige con el botón de Ajustes › Copias de seguridad.'));
}

const running = () => !!compose('ps', '-q', '--status', 'running', 'postgres').stdout?.trim();

function main(asked) {
  if (!existsSync(envFile)) throw new Error(say('The .env file is missing: install the application first (README).', 'Falta el archivo .env: instala antes la aplicación (README).'));
  connect();
  if (asked === '--connect') return;
  const before = readFileSync(envFile, 'utf8');
  // A relative path counts from infra/, as in docker-compose.app.yml.
  const old = resolve(root, 'infra', parseEnv(before).BACKUP_DIR || '../backups');
  const picked = asked || ask();
  if (!picked) return console.log(say('No folder chosen. Everything stays as it was.', 'No has elegido ninguna carpeta. Todo sigue como estaba.'));
  const folder = cleanFolder(resolve(picked));

  // Writing is tried before changing anything.
  mkdirSync(folder, { recursive: true });
  const probe = join(folder, '.motorops-prueba');
  writeFileSync(probe, '');
  rmSync(probe);

  if (resolve(folder) !== old && existsSync(old)) {
    const copies = readdirSync(old).filter((f) => f.endsWith('.dump') && !existsSync(join(folder, f)));
    for (const f of copies) copyFileSync(join(old, f), join(folder, f), constants.COPYFILE_EXCL);
    if (copies.length) console.log(say(`Existing backups taken to the new folder: ${copies.length}. The old ones are still in ${old}`, `Copias que ya había, llevadas a la carpeta nueva: ${copies.length}. Las de antes siguen en ${old}`));
  }
  writeFileSync(envFile, withValue(before, 'BACKUP_DIR', folder));

  if (!running()) {
    return console.log(say(`Saved: backups will go to ${folder}\nThe application is not running: it will start using it the next time you start it with pnpm app:up.`, `Guardado: las copias irán a ${folder}\nLa aplicación no está en marcha: empezará a usarla la próxima vez que la arranques con pnpm app:up.`));
  }
  console.log(say('Making a backup to check that it works…', 'Haciendo una copia para comprobar que funciona…'));
  let step = compose('up', '-d', '--no-deps', 'backup');
  if (step.status === 0) step = compose('exec', '-T', 'backup', 'sh', '/backup.sh', 'now');
  if (step.status !== 0) {
    console.error(step.stdout, step.stderr);
    writeFileSync(envFile, before);
    compose('up', '-d', '--no-deps', 'backup');
    throw new Error(say('The backup could not be made there, so the previous folder stays. Try another one.', 'Ahí no se ha podido hacer la copia, así que se queda la carpeta de antes. Prueba con otra.'));
  }
  console.log(say(`Done: backups are kept in ${folder}`, `Listo: las copias se guardan en ${folder}`));
}

if (import.meta.main) {
  try {
    main(process.argv.slice(2).join(' '));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
