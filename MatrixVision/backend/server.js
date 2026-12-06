import express from 'express';
import cors from 'cors';
import multer from 'multer';
import processRoutes from './routes/process.js';
import visionRoutes from './routes/visionRoutes.js';

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(
  cors({
    origin: '*',
    methods: ['GET', 'POST', 'OPTIONS'],
  })
);
app.use(express.json({ limit: '15mb' }));

// Primary 5-Stage Linear Algebra API routes (/inspect, /transform, /enhance, /compress, /pipeline)
app.use('/api', processRoutes);

// Backwards-compatible legacy routes if any sub-view uses them
app.use('/api', visionRoutes);

app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Image exceeds the 15 MB upload limit. Try a smaller file.'
        : `Upload error: ${err.message}`;
    return res.status(400).json({ error: message });
  }

  const status = err.statusCode || 500;
  res.status(status).json({
    error: err.message || 'Internal MatrixVision processing error.',
  });
});

const server = app.listen(PORT, () => {
  console.log(`MatrixVision 5-Stage Engine listening on http://localhost:${PORT}`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(
      `Port ${PORT} is already in use. Stop the existing process or set PORT to run MatrixVision backend.`
    );
    process.exit(1);
  }
  throw err;
});
