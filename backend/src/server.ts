import './env.js';
import { startWorker } from './deposits/service.js';
import { app } from './app.js';

const port = Number(process.env.PORT ?? process.env.API_PORT ?? 4000);
if ((process.env.JWT_ACCESS_SECRET?.length ?? 0) < 32)
  throw Error('Configure JWT_ACCESS_SECRET with at least 32 random characters');
if (
  process.env.NODE_ENV === 'production' &&
  !process.env.FRONTEND_URL?.split(',').every((value) => {
    try {
      const url = new URL(value.trim());
      return url.protocol === 'https:' && url.origin === value.trim();
    } catch {
      return false;
    }
  })
)
  throw Error('Configure HTTPS frontend origins for production');
app.listen(port, process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1', () => {
  if (process.env.SIMULATOR_WORKER === 'true') startWorker();
  console.log(`SUMVIO API listening on http://localhost:${port}`);
});
