import { readFileSync } from 'node:fs';
import { CHANGE_TYPES } from '@motorops/shared';
import { CHANGES } from './changes.service.js';

it('the card has a name for each type and field that can be proposed', () => {
  const { create, update, fields } = JSON.parse(readFileSync('../web/messages/es.json', 'utf8')).assistantChanges;
  const asked = CHANGE_TYPES.flatMap((t) => [...Object.keys(CHANGES[t].create.schema.shape), ...Object.keys(CHANGES[t].update.schema.shape)]);
  expect(asked.filter((f) => !(f in fields))).toEqual([]);
  expect(CHANGE_TYPES.filter((t) => !create[t] || !update[t])).toEqual([]);
});
