import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import authRoutes from './routes/auth.js';
import commitmentRoutes from './routes/commitments.js';
import insightRoutes from './routes/insights.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '200kb' }));

app.get('/api/health', (_req, res) => res.json({ ok: true, name: 'BolProof', motto: 'Jo bola, woh darj hua' }));
app.use('/api/auth', authRoutes);
app.use('/api/commitments', commitmentRoutes);
app.use('/api', insightRoutes);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// In production (after `npm run build`), serve the React app from the same port.
// During `npm run dev` the app is served by Vite on :5173 instead, so an old build is never shown.
const dist = path.join(__dirname, '..', '..', 'client', 'dist');
const devMode = process.argv.includes('--dev');
if (!devMode && fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  app.get('/', (_req, res) => res.type('text/plain').send(
    'BolProof API is running.\nOpen the app at http://localhost:5173 (npm run dev), or run `npm run build` to serve it from here.',
  ));
}

app.use((err, _req, res, _next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Galat data bheja gaya / Invalid JSON' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Data bahut bada hai / Request too large' });
  console.error(err);
  res.status(500).json({ error: 'Kuch gadbad hui, dobara koshish karein / Something went wrong' });
});
