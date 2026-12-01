/* Run migrations explicitly: node server/migrate.mjs */
import { migrate } from '../api/_lib/db.js';
await migrate();
console.log('migrations applied to', process.env.LIBSQL_URL || 'file:./wo24-local.db');
process.exit(0);