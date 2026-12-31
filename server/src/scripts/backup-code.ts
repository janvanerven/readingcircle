// Prints a code that opens the Technical Admin page. In the container:
//   docker exec <container> backup-code
import 'dotenv/config';
import { sqlite } from '../db';
import { initializeDatabase } from '../db/init';
import { createBackupCode } from '../services/backupCode';
import { getGeneralSettings } from '../services/settings';

initializeDatabase(sqlite);
console.log(`Backup code: ${createBackupCode()}`);
console.log(`Enter it at ${getGeneralSettings().appUrl}/technical within 10 minutes. It works once, and replaces any earlier code.`);
