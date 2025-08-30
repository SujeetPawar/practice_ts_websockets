import { Request, Response } from 'express';
import * as fs from 'fs';
import * as path from 'path';

// Configuration
const CLIENT_FILE_PATH = path.join(__dirname, '../../public/log-viewer.html');
const WS_PORT = process.env.WS_PORT ? parseInt(process.env.WS_PORT) : 8080;
const LOG_FILE_PATH = process.env.LOG_FILE || path.join(__dirname, '../../log.txt');

/**
 * Serves the log viewer HTML page
 */
const getLogViewer = (req: Request, res: Response): void => {
    // Check if client file exists
    if (!fs.existsSync(CLIENT_FILE_PATH)) {
        res.status(404).send('Log viewer HTML file not found. Please ensure public/log-viewer.html exists.');
        return;
    }

    // Read and serve the file
    fs.readFile(CLIENT_FILE_PATH, 'utf8', (err, content) => {
        if (err) {
            console.error('Error reading HTML file:', err);
            res.status(500).send('Error loading log viewer: ' + err.message);
        } else {
            // Replace WebSocket port placeholder with actual port
            content = content.replace(/\{\{WS_PORT\}\}/g, WS_PORT.toString());
            
            res.setHeader('Content-Type', 'text/html');
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.send(content);
        }
    });
};

/**
 * Health check endpoint
 */
const getHealth = (req: Request, res: Response): void => {
    res.json({
        status: 'healthy',
        logFile: LOG_FILE_PATH,
        wsPort: WS_PORT,
        timestamp: new Date().toISOString()
    });
};

/**
 * Server statistics endpoint
 */
const getStats = (req: Request, res: Response): void => {
    const memoryUsage = process.memoryUsage();
    const uptime = process.uptime();
    
    const stats = {
        uptime: {
            seconds: uptime,
            formatted: formatUptime(uptime)
        },
        memory: {
            rss: `${Math.round(memoryUsage.rss / 1024 / 1024)}MB`,
            heapUsed: `${Math.round(memoryUsage.heapUsed / 1024 / 1024)}MB`,
            heapTotal: `${Math.round(memoryUsage.heapTotal / 1024 / 1024)}MB`,
            external: `${Math.round((memoryUsage.external || 0) / 1024 / 1024)}MB`
        },
        config: {
            logFile: LOG_FILE_PATH,
            wsPort: WS_PORT
        },
        nodejs: {
            version: process.version,
            platform: process.platform,
            arch: process.arch
        },
        timestamp: new Date().toISOString()
    };
    
    res.json(stats);
};

/**
 * Helper function to format uptime
 */
function formatUptime(seconds: number): string {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    
    const parts = [];
    if (days > 0) parts.push(`${days}d`);
    if (hours > 0) parts.push(`${hours}h`);
    if (minutes > 0) parts.push(`${minutes}m`);
    parts.push(`${secs}s`);
    
    return parts.join(' ');
}

export const logController = {
    getLogViewer,
    getHealth,
    getStats
};
