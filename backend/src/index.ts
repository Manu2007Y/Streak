import 'dotenv/config';
import { createApp } from './app.js';
import { closePendingDays } from './services/dayCloser.js';
import { lockCompletedPeriods } from './services/periodLocker.js';

const port = Number(process.env.PORT ?? 3001);
const app = createApp();

async function runHousekeeping() {
  const now = new Date();
  await closePendingDays(now);
  await lockCompletedPeriods(now);
}

// Catch up unclosed days & periods on startup and every 5 minutes
void runHousekeeping().catch((err) => {
  console.error('Startup housekeeping failed:', err);
});

setInterval(() => {
  void runHousekeeping().catch((err) => {
    console.error('Scheduled housekeeping failed:', err);
  });
}, 5 * 60 * 1000);

app.listen(port, () => {
  console.log(`Streak backend listening on http://localhost:${port}`);
});
