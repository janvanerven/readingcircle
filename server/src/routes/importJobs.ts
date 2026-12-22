import { Router, Request, Response, NextFunction } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authenticate, requireAdmin, requireSetupComplete } from '../middleware/auth';
import { AppError } from '../middleware/error';
import {
  commitImportJob,
  createImportJob,
  getImportJob,
  listImportJobs,
  removeImportJob,
  updateImportRow,
} from '../services/importJobs';

export const importJobRoutes = Router();

// Following a job and reviewing up to 500 rows takes many small requests, so these routes
// are exempt from the global API limit and have this one instead
importJobRoutes.use(rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later' },
}));

importJobRoutes.use(authenticate);
importJobRoutes.use(requireSetupComplete);
importJobRoutes.use(requireAdmin);

// Start an import: rows are looked up in the background, then wait for review
importJobRoutes.post('/', (req: Request, res: Response, next: NextFunction) => {
  try {
    res.status(201).json(createImportJob(req.body?.rows, req.user!.id));
  } catch (err) {
    next(err);
  }
});

importJobRoutes.get('/', (_req: Request, res: Response, next: NextFunction) => {
  try {
    res.json(listImportJobs());
  } catch (err) {
    next(err);
  }
});

importJobRoutes.get('/:id', (req: Request, res: Response, next: NextFunction) => {
  try {
    res.json(getImportJob(req.params.id as string));
  } catch (err) {
    next(err);
  }
});

// Edit a row, adopt one of its candidates and/or skip it
importJobRoutes.put('/:id/rows/:rowId', (req: Request, res: Response, next: NextFunction) => {
  try {
    const { candidateIndex, skip, ...fields } = req.body ?? {};
    if (candidateIndex !== undefined && typeof candidateIndex !== 'number') {
      throw new AppError(400, 'candidateIndex must be a number');
    }
    if (skip !== undefined && typeof skip !== 'boolean') {
      throw new AppError(400, 'skip must be a boolean');
    }
    res.json(updateImportRow(req.params.id as string, req.params.rowId as string, { fields, candidateIndex, skip }));
  } catch (err) {
    next(err);
  }
});

// Add all matched rows to the reading list
importJobRoutes.post('/:id/commit', (req: Request, res: Response, next: NextFunction) => {
  try {
    res.json(commitImportJob(req.params.id as string, req.user!.id));
  } catch (err) {
    next(err);
  }
});

// Cancel a running import, or delete a finished one
importJobRoutes.delete('/:id', (req: Request, res: Response, next: NextFunction) => {
  try {
    removeImportJob(req.params.id as string);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
