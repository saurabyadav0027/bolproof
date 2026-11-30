import './env.js';
import { app } from './app.js';

const PORT = Number(process.env.PORT) || 4000;
const server = app.listen(PORT, () => {
  console.log(`BolProof API running on http://localhost:${PORT}`);
  console.log('Open the app at http://localhost:5173 (dev) — this port is the API.');
});
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\nPort ${PORT} is already in use — BolProof may already be running in another terminal.`);
    console.error(`Stop it (Ctrl + C there) or run on another port: PORT=4001 npm run dev\n`);
    process.exit(1);
  }
  throw err;
});
