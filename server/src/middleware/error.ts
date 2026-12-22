import { Request, Response, NextFunction } from 'express';

export class AppError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public code?: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

// body-parser / http-errors style errors carry a client error status
function getClientErrorStatus(err: Error): number | null {
  const { status, statusCode } = err as { status?: unknown; statusCode?: unknown };
  const code = status ?? statusCode;
  return typeof code === 'number' && code >= 400 && code < 500 ? code : null;
}

function getClientErrorMessage(err: Error, status: number): string {
  const { type, expose } = err as { type?: string; expose?: boolean };
  if (type === 'entity.parse.failed') return 'Invalid JSON in request body';
  if (status === 413) return 'Request body is too large';
  return expose ? err.message : 'Bad request';
}

export function errorHandler(err: Error, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: err.message,
      ...(err.code && { code: err.code }),
    });
    return;
  }

  const clientStatus = getClientErrorStatus(err);
  if (clientStatus !== null) {
    res.status(clientStatus).json({ error: getClientErrorMessage(err, clientStatus) });
    return;
  }

  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
}
