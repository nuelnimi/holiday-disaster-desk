// The Sprite's alarm clock runs this file at the minute of the next nudge: send what is due, then set the alarm again.
import { openDb } from './db.js';
import { round, setAlarm } from './alerts.js';

const db = openDb(process.env.DB_PATH ?? 'data/desk.db');
await setAlarm(await round(db));
