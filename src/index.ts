/**
 * Simple Express server with log watching functionality
 * This is a basic setup - for production use src/log-server.ts instead
 */

import express, { Express } from 'express';
import { logger } from './middleware/logger';
import logRoutes from './routes/logRoutes';
import { LogWatcher, LogWebSocketServer } from './service/websocket_service/websocket';
import * as path from 'path';

const app: Express = express();
const port: number = 3000;
const wsPort: number = 8080;
const logFilePath = path.join(__dirname, '../log.txt');

// Middleware - logs all requests to see what's happening
app.use(express.json());
app.use(logger);

// Routes - only log-related routes
app.use('/log', logRoutes);

// Root route redirect to log viewer
app.get('/', (req, res) => {
    res.redirect('/log/viewer');
});

// Initialize WebSocket server for log watching
const logWatcher = new LogWatcher(logFilePath);
const wsServer = new LogWebSocketServer(logWatcher, logFilePath);

// Start log watcher and WebSocket server
logWatcher.start();
wsServer.start({ port: wsPort });

app.listen(port, () => {
    console.log(`Log Watcher Server is running on http://localhost:${port}`);
    console.log(`WebSocket server running on ws://localhost:${wsPort}`);
    console.log(`Visit http://localhost:${port}/log/viewer to view logs`);
});
