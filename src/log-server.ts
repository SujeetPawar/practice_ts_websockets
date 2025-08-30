/**
 * Log Server Application
 * Main entry point for the log watching service
 * Provides both HTTP server for web client and WebSocket server for real-time updates
 */

import * as http from 'http';
import * as fs from 'fs';
import * as path from 'path';
import * as url from 'url';
import { LogWatcher, LogWebSocketServer } from './service/websocket_service/websocket';

// Configuration
const HTTP_PORT = process.env.HTTP_PORT ? parseInt(process.env.HTTP_PORT) : 3000;
const WS_PORT = process.env.WS_PORT ? parseInt(process.env.WS_PORT) : 8080;
const LOG_FILE_PATH = process.env.LOG_FILE || path.join(__dirname, '..', 'log.txt');
const CLIENT_FILE_PATH = path.join(__dirname, '..', 'public', 'log-viewer.html');

/**
 * Creates and configures the HTTP server
 * Serves the HTML client and provides API endpoints
 */
function createHttpServer(): http.Server {
    const server = http.createServer((req, res) => {
        // Log all incoming requests (middleware functionality)
        console.log(`${new Date().toISOString()} - ${req.method} ${req.url} from ${req.socket.remoteAddress}`);
        
        // Set CORS headers for development
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

        // Handle preflight requests
        if (req.method === 'OPTIONS') {
            res.writeHead(200);
            res.end();
            return;
        }

        // Route handling
        if (req.url === '/' || req.url === '/log') {
            // Serve the HTML client
            serveHtmlClient(res);
        } else if (req.url === '/health') {
            // Health check endpoint
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                status: 'healthy',
                logFile: LOG_FILE_PATH,
                wsPort: WS_PORT,
                timestamp: new Date().toISOString()
            }));
        } else if (req.url === '/stats') {
            // Statistics endpoint
            const stats = getServerStats();
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(stats));
        } else {
            // 404 for unknown routes
            res.writeHead(404, { 'Content-Type': 'text/plain' });
            res.end('Not Found');
        }
    });

    return server;
}

/**
 * Serves the HTML client file
 * Reads from the external HTML file and replaces placeholders
 */
function serveHtmlClient(res: http.ServerResponse): void {
    // Check if client file exists
    if (!fs.existsSync(CLIENT_FILE_PATH)) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Client HTML file not found. Please ensure public/log-viewer.html exists.');
        return;
    }

    // Read and serve the file
    fs.readFile(CLIENT_FILE_PATH, 'utf8', (err, content) => {
        if (err) {
            console.error('Error reading HTML file:', err);
            res.writeHead(500, { 'Content-Type': 'text/plain' });
            res.end('Error loading client: ' + err.message);
        } else {
            // Replace WebSocket port placeholder with actual port
            content = content.replace(/\{\{WS_PORT\}\}/g, WS_PORT.toString());
            
            res.writeHead(200, { 
                'Content-Type': 'text/html',
                'Cache-Control': 'no-cache, no-store, must-revalidate'
            });
            res.end(content);
        }
    });
}

/**
 * Gets server statistics
 * Returns current server metrics and configuration
 */
function getServerStats(): any {
    const memoryUsage = process.memoryUsage();
    const uptime = process.uptime();
    
    return {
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
            wsPort: WS_PORT,
            httpPort: HTTP_PORT
        },
        nodejs: {
            version: process.version,
            platform: process.platform,
            arch: process.arch
        },
        timestamp: new Date().toISOString()
    };
}

/**
 * Formats uptime in human-readable format
 * @param seconds - Uptime in seconds
 * @returns Formatted string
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

/**
 * Main application entry point
 * Initializes and starts all services
 */
async function main(): Promise<void> {
    console.log('╔══════════════════════════════════════╗');
    console.log('║     Log Watcher Server Starting      ║');
    console.log('╚══════════════════════════════════════╝');
    console.log('');
    console.log('📁 Log file:', LOG_FILE_PATH);
    console.log('🌐 HTTP port:', HTTP_PORT);
    console.log('🔌 WebSocket port:', WS_PORT);
    console.log('');

    // Verify HTML client exists
    if (!fs.existsSync(CLIENT_FILE_PATH)) {
        console.error('⚠️  Warning: HTML client file not found at:', CLIENT_FILE_PATH);
        console.error('   The web interface will not be available.');
        console.error('   Please ensure public/log-viewer.html exists.');
        console.log('');
    }

    // Ensure log file exists
    if (!fs.existsSync(LOG_FILE_PATH)) {
        console.log('📝 Creating log file...');
        const logDir = path.dirname(LOG_FILE_PATH);
        if (!fs.existsSync(logDir)) {
            fs.mkdirSync(logDir, { recursive: true });
        }
        fs.writeFileSync(LOG_FILE_PATH, '');
    }

    // Initialize log watcher
    const logWatcher = new LogWatcher(LOG_FILE_PATH);
    
    // Initialize WebSocket server
    const wsServer = new LogWebSocketServer(logWatcher, LOG_FILE_PATH);
    
    // Create and start HTTP server
    const httpServer = createHttpServer();
    
    // Start services
    try {
        logWatcher.start();
        wsServer.start({ port: WS_PORT });
        
        await new Promise<void>((resolve, reject) => {
            httpServer.listen(HTTP_PORT, () => {
                resolve();
            }).on('error', reject);
        });

        console.log('╔══════════════════════════════════════╗');
        console.log('║   ✅ Server started successfully!    ║');
        console.log('╚══════════════════════════════════════╝');
        console.log('');
        console.log('📊 Access the log viewer at:');
        console.log(`   http://localhost:${HTTP_PORT}/log`);
        console.log('');
        console.log('🔧 API Endpoints:');
        console.log(`   Health: http://localhost:${HTTP_PORT}/health`);
        console.log(`   Stats:  http://localhost:${HTTP_PORT}/stats`);
        console.log('');
        console.log('📌 WebSocket endpoint:');
        console.log(`   ws://localhost:${WS_PORT}`);
        console.log('');
        console.log('Press Ctrl+C to stop the server');
        console.log('─'.repeat(40));

    } catch (error: any) {
        console.error('❌ Failed to start server:', error.message);
        process.exit(1);
    }

    // Handle graceful shutdown
    let isShuttingDown = false;
    
    const shutdown = async () => {
        if (isShuttingDown) return;
        isShuttingDown = true;
        
        console.log('\n');
        console.log('─'.repeat(40));
        console.log('🛑 Shutting down servers...');
        
        // Stop services in order
        logWatcher.stop();
        wsServer.stop();
        
        await new Promise<void>((resolve) => {
            httpServer.close(() => {
                console.log('✅ HTTP server stopped');
                resolve();
            });
        });
        
        console.log('👋 Goodbye!');
        process.exit(0);
    };

    // Register shutdown handlers
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);

    // Handle uncaught errors
    process.on('uncaughtException', (err) => {
        console.error('❌ Uncaught exception:', err);
        shutdown().then(() => process.exit(1));
    });

    process.on('unhandledRejection', (reason, promise) => {
        console.error('❌ Unhandled rejection at:', promise, 'reason:', reason);
    });
}

// Start the application
main().catch((err) => {
    console.error('❌ Failed to start server:', err);
    process.exit(1);
});
