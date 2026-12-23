import { z } from 'zod';
import type { Request } from 'express';
import { AppError } from '../middleware/error';
import { isValidIsoDate } from './validation';

/**
 * Reads a request body against a schema. Bodies are untyped JSON, so nothing in them can be
 * trusted to have the type the client code gives it. Answers 400 with `message`, or with what
 * the schema says about the first field that is wrong.
 */
export function parseBody<Shape extends z.ZodRawShape>(
  req: Request,
  shape: Shape,
  message?: string,
): z.infer<z.ZodObject<Shape>> {
  const result = z.object(shape).safeParse(req.body ?? {});
  if (!result.success) {
    throw new AppError(400, message ?? result.error.issues[0]?.message ?? 'Invalid request');
  }
  return result.data;
}

/** A string with something in it. */
export const text = z.string().min(1);

/** The id of something, required. */
export function idField(message: string) {
  return z.string({ error: message }).min(1, message);
}

/** Free text that may be left out or cleared with null. */
export function optionalText(name: string, maxLength: number) {
  return z.string({ error: `${name} must be text` })
    .max(maxLength, `${name} must be under ${maxLength} characters`)
    .nullish();
}

/** An ISO date, with or without a time. */
export const isoDate = z.string().refine(isValidIsoDate, 'Invalid date/time value');

/** A list of objects, each read against the same shape. */
export function listOf<Shape extends z.ZodRawShape>(shape: Shape, listMessage: string, itemMessage?: string) {
  return z.array(z.object(shape, itemMessage ? { error: itemMessage } : undefined), { error: listMessage });
}

export { z };
