/**
 * WebSocket client for server communication.
 */

class WebSocketManager {
    constructor() {
        this.socket = null;
        this.connected = false;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 10;
        this.reconnectInterval = 3000; // 3 seconds
        this.reconnectTimer = null;
        
        // User info
        this.userId = null;
        this.userColor = null;
        this.username = null;
        this.roomId = null;
        
    // Cursor throttle (~30/s)
        this.lastCursorSend = 0;
        this.cursorThrottle = 33; // ~30 updates per second
        
    // Latency tracking
        this.lastPingTime = 0;
        this.latency = 0;
        
    // Callbacks
        this.onConnected = null;
        this.onDisconnected = null;
        this.onUserAssigned = null;
        this.onUserList = null;
        this.onDraw = null;
        this.onDrawBatch = null;
        this.onUndo = null;
        this.onRedo = null;
        this.onClear = null;
        this.onCursorMove = null;
        this.onUserJoin = null;
        this.onUserLeave = null;
        this.onSyncState = null;
    this.onDrawLive = null;
    this.onStrokeEnd = null;
    }
    
    connect(roomId = 'default') {
        try {
            // Get room from URL or use default
            const urlParams = new URLSearchParams(window.location.search);
            this.roomId = urlParams.get('room') || roomId;
            
            // Connect to backend server
            const serverUrl = 'http://localhost:5000';
            
            this.socket = io(serverUrl, {
                query: { room: this.roomId }
            });
            
            this.setupEventHandlers();
            
            console.log('Connecting to server...');
        } catch (error) {
            console.error('Connection error:', error);
            this.scheduleReconnect();
        }
    }
    
    setupEventHandlers() {
        // Connection events
        this.socket.on('connect', () => {
            console.log('Connected to server');
            this.connected = true;
            this.reconnectAttempts = 0;
            
            if (this.onConnected) {
                this.onConnected();
            }
            
            // Start latency monitoring
            this.startLatencyMonitoring();
        });
        
        this.socket.on('disconnect', (reason) => {
            console.log('Disconnected from server:', reason);
            this.connected = false;
            
            if (this.onDisconnected) {
                this.onDisconnected(reason);
            }
            
            // Try to reconnect
            if (reason === 'io server disconnect') {
                // Reconnect manually
                this.scheduleReconnect();
            }
        });
        
        this.socket.on('connect_error', (error) => {
            console.error('Connection error:', error);
            this.scheduleReconnect();
        });
        
        // User assignment
        this.socket.on('user-assigned', (data) => {
            console.log('User assigned:', data);
            this.userId = data.id;
            this.userColor = data.color;
            this.username = data.username;
            this.roomId = data.roomId;
            
            if (this.onUserAssigned) {
                this.onUserAssigned(data);
            }
        });
        
        // User list updates
        this.socket.on('user-list', (userList) => {
            if (this.onUserList) {
                this.onUserList(userList);
            }
        });
        
        // Drawing events
        this.socket.on('draw', (operation) => {
            if (this.onDraw) {
                this.onDraw(operation);
            }
        });
        
        this.socket.on('draw-batch', (data) => {
            if (this.onDrawBatch) {
                this.onDrawBatch(data.events);
            }
        });

        // Live drawing preview (not persisted)
        this.socket.on('draw-live', (data) => {
            if (this.onDrawLive) {
                this.onDrawLive(data);
            }
        });

        // Stroke end notification to clear live previews
        this.socket.on('stroke-end', (data) => {
            if (this.onStrokeEnd) {
                this.onStrokeEnd(data);
            }
        });
        
        // Undo/Redo events
        this.socket.on('undo', (data) => {
            if (this.onUndo) {
                this.onUndo(data);
            }
        });
        
        this.socket.on('redo', (data) => {
            if (this.onRedo) {
                this.onRedo(data);
            }
        });
        
        // Clear event
        this.socket.on('clear', (data) => {
            if (this.onClear) {
                this.onClear(data);
            }
        });
        
        // Cursor movement
        this.socket.on('cursor-move', (data) => {
            if (this.onCursorMove) {
                this.onCursorMove(data);
            }
        });
        
        // User join/leave
        this.socket.on('user-join', (data) => {
            if (this.onUserJoin) {
                this.onUserJoin(data);
            }
        });
        
        this.socket.on('user-leave', (data) => {
            if (this.onUserLeave) {
                this.onUserLeave(data);
            }
        });
        
        // State synchronization
        this.socket.on('sync-state', (data) => {
            console.log('Received state sync:', data.operations.length, 'operations');
            if (this.onSyncState) {
                this.onSyncState(data);
            }
        });
        
        // Latency response
        this.socket.on('pong', () => {
            this.latency = Date.now() - this.lastPingTime;
            if (window.updateLatency) {
                window.updateLatency(this.latency);
            }
        });
    }
    
    scheduleReconnect() {
        if (this.reconnectTimer) return; // already scheduled
        
        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
            console.error('Max reconnection attempts reached');
            return;
        }
        
        this.reconnectAttempts++;
        console.log(`Reconnecting in ${this.reconnectInterval}ms (attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})`);
        
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            this.connect(this.roomId);
        }, this.reconnectInterval);
    }
    
    // Send methods
    sendDraw(data) {
        if (!this.connected) return;
        
        this.socket.emit('draw', data);
    }

    // Send live drawing segment (preview)
    sendDrawLive(data) {
        if (!this.connected) return;

        this.socket.emit('draw-live', data);
    }
    
    sendUndo() {
        if (!this.connected) return;
        
        this.socket.emit('undo');
    }
    
    sendRedo() {
        if (!this.connected) return;
        
        this.socket.emit('redo');
    }
    
    sendClear() {
        if (!this.connected) return;
        
        this.socket.emit('clear');
    }
    
    sendCursorMove(x, y) {
        if (!this.connected) return;
        
        // Throttle cursor updates
        const now = Date.now();
        if (now - this.lastCursorSend < this.cursorThrottle) {
            return;
        }
        
        this.lastCursorSend = now;
        this.socket.emit('cursor-move', { x, y });
    }
    
    // Latency monitoring
    startLatencyMonitoring() {
        setInterval(() => {
            if (this.connected) {
                this.lastPingTime = Date.now();
                this.socket.emit('ping');
            }
        }, 2000); // Ping every 2 seconds
    }
    
    // Getters
    isConnected() {
        return this.connected;
    }
    
    getUserInfo() {
        return {
            id: this.userId,
            color: this.userColor,
            username: this.username,
            roomId: this.roomId
        };
    }
    
    getLatency() {
        return this.latency;
    }
    
    // Disconnect
    disconnect() {
        if (this.socket) {
            this.socket.disconnect();
        }
        
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
    }
}
