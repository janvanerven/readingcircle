import { Router } from 'express';
import { authenticate, requireSetupComplete } from '../../middleware/auth';
import { candidateRoutes } from './candidates';
import { coreRoutes } from './core';
import { dateRoutes } from './dates';
import { importRoutes } from './import';
import { reminderRoutes } from './reminders';
import { top5Routes } from './top5';
import { voteRoutes } from './votes';

/** Everything under /api/meets, for logged-in members. */
export const meetRoutes = Router();

meetRoutes.use(authenticate);
meetRoutes.use(requireSetupComplete);

// Fixed paths (/top5/latest, /import) go first, or /:id would take them for a meet id
meetRoutes.use(top5Routes);
meetRoutes.use(importRoutes);
meetRoutes.use(coreRoutes);
meetRoutes.use(candidateRoutes);
meetRoutes.use(voteRoutes);
meetRoutes.use(dateRoutes);
meetRoutes.use(reminderRoutes);
