/**
 * WebSocket Log Watcher Service
 * Real-time log monitoring with WebSocket support for multiple clients
 * Efficiently handles large log files using backward reading strategy
 */

import { WebSocket, WebSocketServer } from 'ws';
import * as fs from 'fs';
import * as path from 'path';
import { EventEmitter } from 'events';
import { Server as HTTPServer } from 'http';

// Configuration constants
const LAST_N_LINES = 10; // Number of lines to show on initial connection
const BUFFER_SIZE = 65536; // 64KB buffer for reading large files
const HEARTBEAT_INTERVAL = 30000; // 30 seconds for ping/pong keep-alive

/**
 * Message types for WebSocket communication
 */
enum MessageType {
    INITIAL = 'initial',
    UPDATE = 'update',
    ERROR = 'error',
    HEARTBEAT = 'heartbeat'
}

/**
 * WebSocket message interface
 */
interface WSMessage {
    type: MessageType;
    data?: string | string[];
    message?: string;
    timestamp: string;
}

/**
 * Client connection interface to track connected clients
 */
interface ClientConnection extends WebSocket {
    isAlive: boolean;
    clientId: string;
}

/**
 * LogWatcher class - Monitors log file for changes
 * Uses fs.watch for efficient file monitoring without polling
 * Emits events when new lines are detected in the log file
 */
export class LogWatcher extends EventEmitter {
    private filePath: string;
    private watcher: fs.FSWatcher | null = null;
    private lastSize: number = 0;
    private isWatching: boolean = false;

    constructor(filePath: string) {
        super();
        this.filePath = filePath;
    }

    /**
     * Starts watching the log file for changes
     * Initializes file size tracking and sets up file watcher
     */
    public start(): void {
        if (this.isWatching) {
            console.log('Log watcher is already running');
            return;
        }

        // Ensure log file exists
        if (!fs.existsSync(this.filePath)) {
            console.log(`Creating log file: ${this.filePath}`);
            fs.writeFileSync(this.filePath, '');
        }

        // Get initial file size for tracking new content
        try {
            const stats = fs.statSync(this.filePath);
            this.lastSize = stats.size;
        } catch (err) {
            console.error('Error accessing log file:', err);
            this.emit('error', err);
            return;
        }

        // Set up file watcher - more efficient than polling
        this.watcher = fs.watch(this.filePath, (eventType: string) => {
            if (eventType === 'change') {
                this.handleFileChange();
            }
        });

        this.watcher.on('error', (err) => {
            console.error('File watcher error:', err);
            this.emit('error', err);
        });

        this.isWatching = true;
        console.log(`Started watching log file: ${this.filePath}`);
    }

    /**
     * Handles file change events
     * Reads only new content that was appended since last read
     * This is optimized for append-only log files
     */
    private handleFileChange(): void {
        fs.stat(this.filePath, (err, stats) => {
            if (err) {
                console.error('Error getting file stats:', err);
                this.emit('error', err);
                return;
            }

            const currentSize = stats.size;

            // Only process if file has grown (append-only mode)
            if (currentSize > this.lastSize) {
                const start = this.lastSize;
                const length = currentSize - this.lastSize;

                // Read only the new content that was appended
                this.readNewContent(start, length);
                this.lastSize = currentSize;
            } else if (currentSize < this.lastSize) {
                // File was truncated or rotated
                console.log('Log file was truncated or rotated');
                this.lastSize = currentSize;
                this.emit('fileRotated');
            }
        });
    }

    /**
     * Reads new content from specific position in file
     * Uses streams for efficient memory usage with large files
     * @param start - Start position in bytes
     * @param length - Number of bytes to read
     */
    private readNewContent(start: number, length: number): void {
        const stream = fs.createReadStream(this.filePath, {
            start: start,
            end: start + length - 1,
            encoding: 'utf8'
        });

        let buffer = '';

        stream.on('data', (chunk: string | Buffer) => {
            buffer += chunk.toString();
        });

        stream.on('end', () => {
            // Split into lines and emit each complete line
            // Filter out empty lines
            const lines = buffer.split('\n').filter(line => line.trim());
            lines.forEach(line => {
                this.emit('newLine', line);
            });
        });

        stream.on('error', (err) => {
            console.error('Error reading file stream:', err);
            this.emit('error', err);
        });
    }

    /**
     * Stops watching the log file
     * Cleans up file watcher resources
     */
    public stop(): void {
        if (this.watcher) {
            this.watcher.close();
            this.watcher = null;
            this.isWatching = false;
            console.log('Stopped watching log file');
        }
    }
}

/**
 * Efficiently reads the last N lines from a potentially large file
 * Uses backward reading strategy to minimize I/O for large files
 * @param filePath - Path to the log file
 * @param n - Number of lines to read from the end
 * @returns Promise resolving to array of last n lines
 */
export async function getLastNLines(filePath: string, n: number): Promise<string[]> {
    return new Promise((resolve, reject) => {
        fs.stat(filePath, (err, stats) => {
            if (err) {
                if (err.code === 'ENOENT') {
                    // File doesn't exist, return empty array
                    resolve([]);
                } else {
                    reject(err);
                }
                return;
            }

            const fileSize = stats.size;
            if (fileSize === 0) {
                resolve([]);
                return;
            }

            // Start with a reasonable buffer size
            // For typical log lines (~100 chars), 64KB should contain ~650 lines
            let bufferSize = Math.min(BUFFER_SIZE, fileSize);
            let position = Math.max(0, fileSize - bufferSize);

            readLastLinesRecursive(filePath, fileSize, position, bufferSize, n)
                .then(resolve)
                .catch(reject);
        });
    });
}

/**
 * Recursive helper function to read last lines
 * Expands buffer if needed to find enough lines
 * @param filePath - Path to the file
 * @param fileSize - Total size of the file
 * @param position - Current read position
 * @param bufferSize - Current buffer size
 * @param n - Number of lines needed
 */
function readLastLinesRecursive(
    filePath: string,
    fileSize: number,
    position: number,
    bufferSize: number,
    n: number
): Promise<string[]> {
    return new Promise((resolve, reject) => {
        const stream = fs.createReadStream(filePath, {
            start: position,
            end: fileSize - 1,
            encoding: 'utf8'
        });

        let buffer = '';

        stream.on('data', (chunk: string | Buffer) => {
            buffer += chunk.toString();
        });

        stream.on('end', () => {
            const lines = buffer.split('\n').filter(line => line.trim());

            if (lines.length >= n) {
                // We have enough lines, return the last n
                resolve(lines.slice(-n));
            } else if (position === 0) {
                // We've read the entire file, return what we have
                resolve(lines);
            } else {
                // Need to read more from the file
                // Double the buffer size for next iteration
                const newBufferSize = Math.min(bufferSize * 2, fileSize);
                const newPosition = Math.max(0, fileSize - newBufferSize);

                readLastLinesRecursive(filePath, fileSize, newPosition, newBufferSize, n)
                    .then(resolve)
                    .catch(reject);
            }
        });

        stream.on('error', reject);
    });
}

/**
 * WebSocket Server for log streaming
 * Handles multiple client connections and broadcasts log updates
 * Implements heartbeat mechanism for connection health monitoring
 */
export class LogWebSocketServer {
    private wss: WebSocketServer | null = null;
    private clients: Set<ClientConnection> = new Set();
    private logWatcher: LogWatcher;
    private heartbeatInterval: NodeJS.Timeout | null = null;
    private clientCounter: number = 0;
    private logFilePath: string;

    constructor(logWatcher: LogWatcher, logFilePath: string) {
        this.logWatcher = logWatcher;
        this.logFilePath = logFilePath;
    }

    /**
     * Starts the WebSocket server
     * Can attach to existing HTTP server or run standalone
     * @param options - Server options (port or HTTP server)
     */
    public start(options: { port?: number; server?: HTTPServer }): void {
        // Create WebSocket server with provided options
        if (options.server) {
            this.wss = new WebSocketServer({ server: options.server });
            console.log('WebSocket server attached to HTTP server');
        } else if (options.port) {
            this.wss = new WebSocketServer({ port: options.port });
            console.log(`WebSocket server listening on port ${options.port}`);
        } else {
            throw new Error('Either port or server must be provided');
        }

        // Set up connection handler
        this.wss.on('connection', (ws: WebSocket, req) => {
            const clientId = `client_${++this.clientCounter}`;
            const clientIp = req.socket.remoteAddress || 'unknown';
            console.log(`New WebSocket client connected: ${clientId} from ${clientIp}`);
            this.handleNewClient(ws as ClientConnection, clientId);
        });

        // Listen for new log lines from the watcher
        this.logWatcher.on('newLine', (line: string) => {
            this.broadcast({
                type: MessageType.UPDATE,
                data: line,
                timestamp: new Date().toISOString()
            });
        });

        // Handle log file rotation
        this.logWatcher.on('fileRotated', () => {
            this.broadcast({
                type: MessageType.ERROR,
                message: 'Log file was rotated',
                timestamp: new Date().toISOString()
            });
        });

        // Set up heartbeat mechanism
        this.setupHeartbeat();
    }

    /**
     * Handles new client connections
     * Sends initial log lines and sets up event handlers
     * @param ws - WebSocket connection
     * @param clientId - Unique client identifier
     */
    private async handleNewClient(ws: ClientConnection, clientId: string): Promise<void> {
        // Set client properties
        ws.isAlive = true;
        ws.clientId = clientId;

        // Add to clients set
        this.clients.add(ws);

        try {
            // Send last N lines to new client
            const lastLines = await getLastNLines(this.logFilePath, LAST_N_LINES);
            const initialMessage: WSMessage = {
                type: MessageType.INITIAL,
                data: lastLines,
                timestamp: new Date().toISOString()
            };
            ws.send(JSON.stringify(initialMessage));
        } catch (err) {
            console.error(`Error reading initial lines for ${clientId}:`, err);
            const errorMessage: WSMessage = {
                type: MessageType.ERROR,
                message: 'Failed to read initial log lines',
                timestamp: new Date().toISOString()
            };
            ws.send(JSON.stringify(errorMessage));
        }

        // Set up client event handlers
        ws.on('close', () => {
            console.log(`Client disconnected: ${clientId}`);
            this.clients.delete(ws);
        });

        ws.on('error', (err) => {
            console.error(`WebSocket error for ${clientId}:`, err);
            this.clients.delete(ws);
        });

        // Handle pong responses for heartbeat
        ws.on('pong', () => {
            ws.isAlive = true;
        });

        // Handle incoming messages from client
        ws.on('message', (data: Buffer) => {
            try {
                const message = JSON.parse(data.toString());
                console.log(`Message from ${clientId}:`, message);
                // Handle client messages if needed
            } catch (err) {
                console.error(`Invalid message from ${clientId}:`, err);
            }
        });
    }

    /**
     * Broadcasts a message to all connected clients
     * Handles disconnected clients gracefully
     * @param message - Message to broadcast
     */
    private broadcast(message: WSMessage): void {
        const messageStr = JSON.stringify(message);
        const deadClients: ClientConnection[] = [];

        this.clients.forEach((client) => {
            if (client.readyState === WebSocket.OPEN) {
                try {
                    client.send(messageStr);
                } catch (err) {
                    console.error(`Error sending to client ${client.clientId}:`, err);
                    deadClients.push(client);
                }
            } else if (client.readyState !== WebSocket.CONNECTING) {
                // Client is closing or closed
                deadClients.push(client);
            }
        });

        // Remove dead clients
        deadClients.forEach(client => {
            this.clients.delete(client);
            console.log(`Removed dead client: ${client.clientId}`);
        });
    }

    /**
     * Sets up heartbeat mechanism to detect disconnected clients
     * Pings clients periodically and removes unresponsive ones
     */
    private setupHeartbeat(): void {
        this.heartbeatInterval = setInterval(() => {
            const deadClients: ClientConnection[] = [];

            this.clients.forEach((ws) => {
                if (ws.isAlive === false) {
                    deadClients.push(ws);
                    return ws.terminate();
                }

                ws.isAlive = false;
                ws.ping();
            });

            // Remove terminated clients
            deadClients.forEach(client => {
                this.clients.delete(client);
                console.log(`Terminated unresponsive client: ${client.clientId}`);
            });
        }, HEARTBEAT_INTERVAL);
    }

    /**
     * Stops the WebSocket server
     * Closes all client connections and cleans up resources
     */
    public stop(): void {
        // Clear heartbeat interval
        if (this.heartbeatInterval) {
            clearInterval(this.heartbeatInterval);
            this.heartbeatInterval = null;
        }

        // Close all client connections
        this.clients.forEach(client => {
            client.close(1000, 'Server shutting down');
        });
        this.clients.clear();

        // Close WebSocket server
        if (this.wss) {
            this.wss.close(() => {
                console.log('WebSocket server stopped');
            });
            this.wss = null;
        }
    }

    /**
     * Gets the current number of connected clients
     * @returns Number of active connections
     */
    public getClientCount(): number {
        return this.clients.size;
    }
}
