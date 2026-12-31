import { Router, Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { db, schema } from '../db';
import { AppError } from '../middleware/error';

/**
 * Serves profile pictures. An <img> cannot send the access token, so the address itself is the
 * secret: 128 random bits that only members are told, and that change with every upload.
 */
export const avatarRoutes = Router();

avatarRoutes.get('/:id', (req: Request, res: Response, next: NextFunction) => {
  try {
    const avatar = db.select({ mime: schema.userAvatars.mime, data: schema.userAvatars.data }).from(schema.userAvatars)
      .where(eq(schema.userAvatars.id, req.params.id as string)).get();
    if (!avatar) throw new AppError(404, 'Not found');
    res.set({ 'Content-Type': avatar.mime, 'Cache-Control': 'private, max-age=31536000, immutable' }).send(avatar.data);
  } catch (err) {
    next(err);
  }
});
