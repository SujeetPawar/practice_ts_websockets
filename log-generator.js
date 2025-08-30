#!/usr/bin/env node

/**
 * Log Generator Script
 * Simulates continuous log writing to test the log watching functionality
 * Appends random log entries to log.txt every 2-5 seconds
 */
const fs = require("fs")
const path = require("path")
// Log file path
const LOG_FILE = path.join(__dirname, 'log.txt');

// Log levels for variety
const LOG_LEVELS = ['INFO', 'DEBUG', 'WARN', 'ERROR'];

// Sample log messages
const LOG_MESSAGES = [
    'Request processed successfully',
    'Database query executed',
    'Cache hit for key: user_data',
    'File uploaded: document.pdf',
    'API rate limit checked',
    'Session created for new user',
    'Background job scheduled',
    'Email notification sent',
    'Payment processed',
    'Security scan completed',
    'Metrics collected',
    'Configuration reloaded',
    'Webhook delivered',
    'Data synchronization started',
    'Backup process initiated'
];

/**
 * Generates a random log entry with timestamp, level, and message
 * @returns {string} Formatted log entry
 */
function generateLogEntry() {
    const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 19);
    const level = LOG_LEVELS[Math.floor(Math.random() * LOG_LEVELS.length)];
    const message = LOG_MESSAGES[Math.floor(Math.random() * LOG_MESSAGES.length)];
    const requestId = Math.random().toString(36).substring(7);
    
    return `${timestamp} ${level} [${requestId}] ${message}\n`;
}

/**
 * Appends a log entry to the log file
 * Uses fs.appendFile for atomic append operations
 */
function writeLog() {
    const entry = generateLogEntry();
    
    fs.appendFile(LOG_FILE, entry, (err) => {
        if (err) {
            console.error('Error writing to log file:', err);
        } else {
            console.log('Log entry added:', entry.trim());
        }
    });
}

// Start generating logs
console.log('Log generator started. Press Ctrl+C to stop.');
console.log(`Writing to: ${LOG_FILE}`);

// Write initial log entry
writeLog();

setInterval(() => {
    writeLog();
}, Math.random() * 3000 + 10000);

// Handle graceful shutdown
process.on('SIGINT', () => {
    console.log('\nLog generator stopped.');
    process.exit(0);
});
