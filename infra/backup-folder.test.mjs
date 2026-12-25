// pnpm backup:test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEnv } from 'node:util';
import { cleanFolder, withFolder } from './backup-folder.mjs';

test('changes only BACKUP_DIR and reads back as it was written', () => {
  for (const folder of ['D:/copias', 'D:/Copias del taller', 'D:/Muñoz & hijos #1 $HOME', '/srv/copias']) {
    for (const env of ['A=1\nBACKUP_DIR=\nB=2\n', 'A=1\r\nBACKUP_DIR=C:/x\r\nB=2\r\n', '# BACKUP_DIR: carpeta\nA=1\nB=2', 'A=1\nB=2\n']) {
      const out = withFolder(env, folder);
      assert.deepEqual({ ...parseEnv(out) }, { A: '1', B: '2', BACKUP_DIR: folder });
      assert.equal(withFolder(out, folder), out);
    }
  }
});

test('rejects what Docker or the .env would not understand', () => {
  assert.throws(() => cleanFolder("D:/l'Hospitalet"));
  assert.throws(() => cleanFolder('\\\\servidor\\copias'));
});
