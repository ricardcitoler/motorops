import { globSync, readFileSync } from 'node:fs';
import { messageTranslator } from '@motorops/shared';
import ts from 'typescript';
import { expect, it } from 'vitest';
import { ERRORS_ES } from './errors.es.js';

/** What the model reads, not a person: it stays as measured by `eval:assistant`. */
const FOR_THE_MODEL = /assistant\/(assistant\.tools|changes\.service)\.ts$/;
const files = [...globSync('src/**/*.ts'), ...globSync('../../packages/shared/src/**/*.ts')]
  .map((f) => f.replaceAll('\\', '/'))
  .filter((f) => !/\.(spec|test)\.ts$/.test(f) && !FOR_THE_MODEL.test(f));
/** Arguments of a schema method that are not a message. */
const CHECKS = /^(min|max|regex|refine|length|addIssue)$/;

function messagesOf(file: string) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const grab = (n: ts.Node): void => {
    if (ts.isStringLiteralLike(n)) found.push(n.text);
    else if (ts.isTemplateExpression(n)) found.push(n.head.text + n.templateSpans.map((s) => `{}${s.literal.text}`).join(''));
    else if (ts.isConditionalExpression(n)) [n.whenTrue, n.whenFalse].forEach(grab);
    else if (ts.isBinaryExpression(n)) [n.left, n.right].forEach(grab);
    else if (ts.isObjectLiteralExpression(n)) n.properties.forEach((p) => ts.isPropertyAssignment(p) && p.name.getText() === 'message' && grab(p.initializer));
  };
  const visit = (n: ts.Node): void => {
    if (ts.isNewExpression(n) && n.expression.getText().endsWith('Exception')) n.arguments?.forEach(grab);
    if (file.includes('shared/src') && ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && CHECKS.test(n.expression.name.text)) n.arguments.forEach(grab);
    if (/(prisma-exception\.filter)\.ts$/.test(file) && ts.isPropertyAssignment(n)) grab(n.initializer);
    ts.forEachChild(n, visit);
  };
  visit(source);
  return found.filter((m) => /[A-Za-z]{2} |^[A-Z]/.test(m));
}

it('every error message has its Spanish translation', () => {
  const missing = files.flatMap((f) => messagesOf(f).filter((m) => !(m in ERRORS_ES)).map((m) => `${f}: ${m}`));
  expect(missing).toEqual([]);
});

it('translates whole messages, with values and joined', () => {
  const es = messageTranslator(ERRORS_ES);
  expect(es('Vehicle not found')).toBe('Vehículo no encontrado');
  expect(es('It cannot go from in progress to delivered')).toBe('No se puede pasar de En curso a Entregada');
  expect(es('Not enough of A.1 (x): 2 available, the invoice has: 3')).toBe('No hay bastante de A.1 (x): quedan 2 disponibles y la factura lleva 3');
  expect(es('The email needs a subject. Give how many months')).toBe('El email necesita asunto. Indica cuántos meses');
  expect(es('Something else')).toBe('Something else');
});
