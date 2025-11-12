/**
 * Simple room manager: creates rooms, tracks users, keeps drawing state per room.
 */

const DrawingState = require('./drawing-state');

class RoomManager {
    constructor() {
    this.rooms = new Map(); // roomId -> room data
    this.userRooms = new Map(); // socketId -> roomId
    }

    // Create or return existing room
    getOrCreateRoom(roomId) {
        if (!this.rooms.has(roomId)) {
            this.rooms.set(roomId, {
                id: roomId,
                users: new Set(),
                drawingState: new DrawingState(1000),
                createdAt: Date.now()
            });
            console.log(`Room created: ${roomId}`);
        }
        return this.rooms.get(roomId);
    }

    // Add user to room
    joinRoom(socketId, roomId = 'default') {
        // Leave current room if in one
        this.leaveRoom(socketId);

        // Get or create room
        const room = this.getOrCreateRoom(roomId);
        
        // Add user to room
        room.users.add(socketId);
        this.userRooms.set(socketId, roomId);

        console.log(`  → User ${socketId} joined room ${roomId} (${room.users.size} users)`);
        
        return room;
    }

    // Remove user from room
    leaveRoom(socketId) {
        const roomId = this.userRooms.get(socketId);
        
        if (!roomId) {
            return null;
        }

        const room = this.rooms.get(roomId);
        
        if (room) {
            room.users.delete(socketId);
            console.log(`  → User ${socketId} left room ${roomId} (${room.users.size} users remaining)`);
            
            // Clean up empty rooms (except default)
            if (room.users.size === 0 && roomId !== 'default') {
                this.rooms.delete(roomId);
                console.log(`  → Room ${roomId} deleted (empty)`);
            }
        }

        this.userRooms.delete(socketId);
        return roomId;
    }

    // Get room object for user
    getUserRoom(socketId) {
        const roomId = this.userRooms.get(socketId);
        return roomId ? this.rooms.get(roomId) : null;
    }

    // Get room id for user
    getUserRoomId(socketId) {
        return this.userRooms.get(socketId);
    }

    // Get user ids in room
    getRoomUsers(roomId) {
        const room = this.rooms.get(roomId);
        return room ? Array.from(room.users) : [];
    }

    // Get drawing state object
    getRoomDrawingState(roomId) {
        const room = this.rooms.get(roomId);
        return room ? room.drawingState : null;
    }

    // Emit to all except one
    broadcastToRoom(io, roomId, event, data, excludeSocketId = null) {
        const room = this.rooms.get(roomId);
        
        if (!room) {
            return;
        }

        for (const socketId of room.users) {
            if (socketId !== excludeSocketId) {
                io.to(socketId).emit(event, data);
            }
        }
    }

    // Emit to all
    broadcastToRoomAll(io, roomId, event, data) {
        const room = this.rooms.get(roomId);
        
        if (!room) {
            return;
        }

        for (const socketId of room.users) {
            io.to(socketId).emit(event, data);
        }
    }

    // Stats for one room
    getRoomStats(roomId) {
        const room = this.rooms.get(roomId);
        
        if (!room) {
            return null;
        }

        return {
            id: room.id,
            userCount: room.users.size,
            operationCount: room.drawingState.getOperationCount(),
            redoCount: room.drawingState.getRedoCount(),
            createdAt: room.createdAt
        };
    }

    // Stats for all rooms
    getAllRoomsStats() {
        const stats = [];
        
        for (const [roomId, room] of this.rooms) {
            stats.push({
                id: roomId,
                userCount: room.users.size,
                operationCount: room.drawingState.getOperationCount(),
                createdAt: room.createdAt
            });
        }
        
        return stats;
    }

    // Count rooms
    getRoomCount() {
        return this.rooms.size;
    }

    // Room exists?
    roomExists(roomId) {
        return this.rooms.has(roomId);
    }

    // Get room by id
    getRoom(roomId) {
        return this.rooms.get(roomId);
    }
}

module.exports = RoomManager;
