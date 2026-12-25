import { messageTranslator } from '@motorops/shared';
import type { NextFunction, Request, Response } from 'express';
import { ERRORS_ES } from './errors.es.js';

const toSpanish = messageTranslator(ERRORS_ES);

/** Whether the web app is in English for whoever makes the request (its `locale` cookie). */
export const inEnglish = (req: Request) => /(?:^|;\s*)locale=en(?:;|$)/.test(req.headers.cookie ?? '');
/** An error message in the language of the request. */
export const errorText = (req: Request, message: string) => (inEnglish(req) ? message : toSpanish(message));

/** Errors are written in English in the code and leave in Spanish, unless the web app is in English. */
export function errorLanguage(req: Request, res: Response, next: NextFunction) {
  if (inEnglish(req)) return next();
  const json = res.json.bind(res);
  res.json = (body: unknown) => {
    const message = res.statusCode >= 400 ? (body as { message?: unknown } | null)?.message : undefined;
    if (typeof message === 'string') return json({ ...(body as object), message: toSpanish(message) });
    if (Array.isArray(message)) return json({ ...(body as object), message: message.map((m) => (typeof m === 'string' ? toSpanish(m) : m)) });
    return json(body);
  };
  next();
}
