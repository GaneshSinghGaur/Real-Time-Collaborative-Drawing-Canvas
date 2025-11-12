const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const RoomManager = require('./rooms');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

// Configuration
const PORT = process.env.PORT || 5000;
const EVENT_BATCH_WINDOW = 16; // milliseconds

// User color palette (at least 10 distinct colors)
const USER_COLORS = [
    '#FF6B6B', '#4ECDC4', '#45B7D1', '#FFA07A', '#98D8C8',
    '#F7DC6F', '#BB8FCE', '#85C1E2', '#F8B739', '#52B788',
    '#E63946', '#A8DADC', '#457B9D', '#F4A261', '#2A9D8F',
    '#E76F51', '#8338EC', '#FB5607', '#FFBE0B', '#3A86FF'
];

// Store connected users
const connectedUsers = new Map(); // socketId -> { id, color, username }
let colorIndex = 0;

// Initialize room manager
const roomManager = new RoomManager();

// Event batching
const eventBatches = new Map(); // roomId -> { events: [], timeout: timeoutId }

// Serve static files from the client directory
app.use(express.static(path.join(__dirname, '../client')));

// Basic route for health check
app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Catch-all route to serve index.html
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '../client/index.html'));
});

// Error handling middleware
app.use((err, req, res, next) => {
    console.error('Server error:', err);
    res.status(500).json({ 
        error: 'Internal server error',
        message: err.message 
    });
});

// WebSocket connection handling
io.on('connection', (socket) => {
    console.log(`User connected: ${socket.id}`);
    
    // Assign unique color to user
    const userColor = USER_COLORS[colorIndex % USER_COLORS.length];
    colorIndex++;
    
    // Create user session
    const user = {
        id: socket.id,
        color: userColor,
        username: `User${connectedUsers.size + 1}`
    };
    
    connectedUsers.set(socket.id, user);
    
    // Join default room (or custom room from query)
    const roomId = socket.handshake.query.room || 'default';
    const room = roomManager.joinRoom(socket.id, roomId);
    
    // Send user their assigned info
    socket.emit('user-assigned', {
        id: user.id,
        color: user.color,
        username: user.username,
        roomId: roomId
    });
    
    // Send current drawing state to new user
    const operations = room.drawingState.getOperations();
    socket.emit('sync-state', {
        operations: operations,
        roomId: roomId
    });
    
    // Broadcast updated user list to room
    broadcastUserListToRoom(roomId);
    
    // Notify others in room about new user
    roomManager.broadcastToRoom(io, roomId, 'user-join', {
        user: {
            id: user.id,
            color: user.color,
            username: user.username
        }
    }, socket.id);
    
    // Log connection
    console.log(`  → Assigned color: ${userColor}, Total users: ${connectedUsers.size}`);
    
    // Handle draw events (finalized strokes)
    socket.on('draw', (data) => {
        try {
            const roomId = roomManager.getUserRoomId(socket.id);
            if (!roomId) return;
            
            const room = roomManager.getRoom(roomId);
            const drawingState = room.drawingState;
            
            // Create operation
            const operation = {
                type: 'draw',
                data: data,
                userId: socket.id,
                timestamp: Date.now()
            };
            
            // Validate and add operation
            if (drawingState.addOperation(operation)) {
                // Batch the event
                batchEvent(roomId, 'draw', operation);

                // Notify peers to clear any live stroke preview for this user
                roomManager.broadcastToRoom(io, roomId, 'stroke-end', {
                    userId: socket.id
                }, socket.id);
            } else {
                console.error('Invalid draw operation:', operation);
            }
        } catch (error) {
            console.error('Error handling draw event:', error);
        }
    });

    // Handle live drawing preview events (not persisted in history)
    socket.on('draw-live', (data) => {
        try {
            const roomId = roomManager.getUserRoomId(socket.id);
            if (!roomId) return;

            // Broadcast live stroke segment to others in the room
            roomManager.broadcastToRoom(io, roomId, 'draw-live', {
                userId: socket.id,
                ...data
            }, socket.id);
        } catch (error) {
            console.error('Error handling draw-live event:', error);
        }
    });
    
    // Handle undo events
    socket.on('undo', () => {
        try {
            const roomId = roomManager.getUserRoomId(socket.id);
            if (!roomId) return;
            
            const room = roomManager.getRoom(roomId);
            const drawingState = room.drawingState;
            
            const undoneOperation = drawingState.undo();
            
            if (undoneOperation) {
                // Broadcast undo to all users in room
                roomManager.broadcastToRoomAll(io, roomId, 'undo', {
                    operation: undoneOperation,
                    userId: socket.id
                });
                
                console.log(`  → Undo in room ${roomId} by ${socket.id}`);
            }
        } catch (error) {
            console.error('Error handling undo event:', error);
        }
    });
    
    // Handle redo events
    socket.on('redo', () => {
        try {
            const roomId = roomManager.getUserRoomId(socket.id);
            if (!roomId) return;
            
            const room = roomManager.getRoom(roomId);
            const drawingState = room.drawingState;
            
            const redoneOperation = drawingState.redo();
            
            if (redoneOperation) {
                // Broadcast redo to all users in room
                roomManager.broadcastToRoomAll(io, roomId, 'redo', {
                    operation: redoneOperation,
                    userId: socket.id
                });
                
                console.log(`  → Redo in room ${roomId} by ${socket.id}`);
            }
        } catch (error) {
            console.error('Error handling redo event:', error);
        }
    });
    
    // Handle clear events
    socket.on('clear', () => {
        try {
            const roomId = roomManager.getUserRoomId(socket.id);
            if (!roomId) return;
            
            const room = roomManager.getRoom(roomId);
            const drawingState = room.drawingState;
            
            drawingState.clear();
            
            // Broadcast clear to all users in room
            roomManager.broadcastToRoomAll(io, roomId, 'clear', {
                userId: socket.id,
                timestamp: Date.now()
            });
            
            console.log(`  → Clear canvas in room ${roomId} by ${socket.id}`);
        } catch (error) {
            console.error('Error handling clear event:', error);
        }
    });
    
    // Handle cursor move events
    socket.on('cursor-move', (data) => {
        try {
            const roomId = roomManager.getUserRoomId(socket.id);
            if (!roomId) return;
            
            const user = connectedUsers.get(socket.id);
            
            // Broadcast cursor position to others in room
            roomManager.broadcastToRoom(io, roomId, 'cursor-move', {
                userId: socket.id,
                username: user.username,
                color: user.color,
                x: data.x,
                y: data.y
            }, socket.id);
        } catch (error) {
            console.error('Error handling cursor-move event:', error);
        }
    });

    // Latency ping-pong for client-side measurement
    socket.on('ping', () => {
        try {
            socket.emit('pong');
        } catch (error) {
            console.error('Error handling ping event:', error);
        }
    });
    
    // Handle disconnection
    socket.on('disconnect', () => {
        console.log(`User disconnected: ${socket.id}`);
        
        const roomId = roomManager.getUserRoomId(socket.id);
        
        if (roomId) {
            // Notify others in room
            roomManager.broadcastToRoom(io, roomId, 'user-leave', {
                userId: socket.id
            });
            
            // Leave room
            roomManager.leaveRoom(socket.id);
            
            // Update user list for room
            broadcastUserListToRoom(roomId);
        }
        
        connectedUsers.delete(socket.id);
        console.log(`  → Total users: ${connectedUsers.size}`);
    });
    
    // Handle connection errors
    socket.on('error', (error) => {
        console.error(`Socket error for ${socket.id}:`, error);
    });
});

// Helper function to broadcast user list to a specific room
function broadcastUserListToRoom(roomId) {
    const roomUsers = roomManager.getRoomUsers(roomId);
    const userList = roomUsers.map(socketId => {
        const user = connectedUsers.get(socketId);
        return {
            id: user.id,
            color: user.color,
            username: user.username
        };
    });
    
    roomManager.broadcastToRoomAll(io, roomId, 'user-list', userList);
}

// Event batching function
function batchEvent(roomId, eventType, data) {
    if (!eventBatches.has(roomId)) {
        eventBatches.set(roomId, {
            events: [],
            timeout: null
        });
    }
    
    const batch = eventBatches.get(roomId);
    batch.events.push({ type: eventType, data: data });
    
    // Clear existing timeout
    if (batch.timeout) {
        clearTimeout(batch.timeout);
    }
    
    // Set new timeout to flush batch
    batch.timeout = setTimeout(() => {
        flushBatch(roomId);
    }, EVENT_BATCH_WINDOW);
}

// Flush batched events
function flushBatch(roomId) {
    const batch = eventBatches.get(roomId);
    
    if (!batch || batch.events.length === 0) {
        return;
    }
    
    // Broadcast batched events
    roomManager.broadcastToRoomAll(io, roomId, 'draw-batch', {
        events: batch.events,
        timestamp: Date.now()
    });
    
    // Clear batch
    batch.events = [];
    batch.timeout = null;
}

// Start server
server.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`Serving static files from: ${path.join(__dirname, '../client')}`);
    console.log(`WebSocket server ready`);
    console.log(`Press Ctrl+C to stop`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
    console.log('SIGTERM signal received: closing servers');
    io.close(() => {
        console.log('WebSocket server closed');
        server.close(() => {
            console.log('HTTP server closed');
            process.exit(0);
        });
    });
});

process.on('SIGINT', () => {
    console.log('\nSIGINT signal received: closing servers');
    io.close(() => {
        console.log('WebSocket server closed');
        server.close(() => {
            console.log('HTTP server closed');
            process.exit(0);
        });
    });
});

// Handle uncaught exceptions
process.on('uncaughtException', (err) => {
    console.error('Uncaught Exception:', err);
    process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('Unhandled Rejection at:', promise, 'reason:', reason);
    process.exit(1);
});

module.exports = { app, server, io, connectedUsers, roomManager };
