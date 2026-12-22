import type { ImportBookFields } from '@readingcircle/shared';

/** Body of PUT /import-jobs/:id/rows/:rowId */
export type RowUpdate = Partial<ImportBookFields> & { candidateIndex?: number; skip?: boolean };
