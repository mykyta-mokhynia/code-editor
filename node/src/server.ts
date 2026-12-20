// Load environment variables first, before any other imports
import * as dotenv from 'dotenv';
dotenv.config();

import express from 'express';

import * as bodyParser from 'body-parser';
import path from 'path';

import { errorMiddleware } from './middlewares/error-middleware';
import { executeQuery } from './db';

const app = express();
app.use(express.json());

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE');
  res.setHeader('Access-Control-Allow-Headers', 'Content-type, Authorization');
  next();
});

const jsonParser = bodyParser.json();
export { app, jsonParser }


// User-facing modules
import "./modules/user/user";
import "./modules/user/course";
import "./modules/user/section";
import "./modules/user/level";
import "./modules/user/sub-level";
import "./modules/user/leaderboard";

// Admin modules
import "./modules/admin/course_create";
import "./modules/admin/course_edit";
import "./modules/admin/course_structure_save";
import "./modules/admin/course_save";

// AI Translation module
import "./modules/ai-translate/translation-endpoint";
import "./modules/ai-assistant/assistant-endpoint";

// Validation module
import "./modules/validators/task-validator";

import "./firebase-auth";

app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use(errorMiddleware);

async function ensureDatabaseConnection() {
  try {
    await executeQuery('SELECT 1', true);
    console.log('[DB] Connection successful');
  } catch (error) {
    console.error('[DB] Connection failed:', error);
    process.exit(1);
  }
}

async function startServer() {
  await ensureDatabaseConnection();

  const PORT = Number(process.env.PORT ?? 3000);
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer().catch(error => {
  console.error('[Server] Failed to start:', error);
  process.exit(1);
});
