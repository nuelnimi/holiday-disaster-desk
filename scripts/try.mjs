// Runs one real rescue in memory. Usage: MODEL_PROVIDER=cli node scripts/try.mjs "what went wrong"
import { openDb, createHome } from '../server/db.js';
import { rescue } from '../server/agent.js';
import { preview } from '../server/desk.js';
const db = openDb(':memory:'), { home } = createHome(db);
const p = await rescue(db, home, process.argv[2] ?? 'Aunt Ruth arrives at 3 p.m. instead of 6 p.m.; the dessert shop is sold out; I have ₦20,000 left.', { say: (s) => console.log('·', JSON.stringify(s)) });
console.log(JSON.stringify(p.plan, null, 1)); console.log(p.meta.ms, 'ms', p.meta.model_calls, 'calls');
console.log(preview(db, home, p.id).check);
