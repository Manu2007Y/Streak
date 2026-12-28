import 'dotenv/config';
import { createApp } from './app.js';
import { closePendingDays } from './services/dayCloser.js';

const port = Number(process.env.PORT ?? 3001);
const app = createApp();

// Catch up unclosed days on startup and every 5 minutes
void closePendingDays(new Date()).catch((err) => {
  console.error('Startup day-closer failed:', err);
});

setInterval(() => {
  void closePendingDays(new Date()).catch((err) => {
    console.error('Scheduled day-closer failed:', err);
  });
}, 5 * 60 * 1000);

app.listen(port, () => {
  console.log(`Streak backend listening on http://localhost:${port}`);
});
