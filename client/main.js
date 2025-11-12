/**
 * App setup: connects canvas, websockets, and UI.
 */

// Global instances
let canvasManager;
let wsManager;

// Remote cursors
const remoteCursors = new Map();

// Local operations list
let operations = [];

// Init app
document.addEventListener('DOMContentLoaded', () => {
    console.log('Initializing Collaborative Canvas...');
    
    // Initialize canvas
    canvasManager = new CanvasManager('canvas');
    window.canvasManager = canvasManager;
    
    // Initialize WebSocket
    wsManager = new WebSocketManager();
    window.wsManager = wsManager;
    
    // Setup WebSocket callbacks
    setupWebSocketCallbacks();
    
    // Setup UI event listeners
    setupUIEventListeners();
    
    // Setup keyboard shortcuts
    setupKeyboardShortcuts();
    
    // Connect to server
    wsManager.connect();
    
    console.log('Application initialized');
});

// Last focused element for modals
let lastFocusedElement = null;

function setupWebSocketCallbacks() {
    // Connection
    wsManager.onConnected = () => {
        updateConnectionStatus(true);
    };
    
    wsManager.onDisconnected = (reason) => {
        updateConnectionStatus(false);
        showNotification('Disconnected from server. Reconnecting...', 'warning');
    };
    
    // User
    wsManager.onUserAssigned = (data) => {
        document.getElementById('currentUserName').textContent = data.username;
        document.getElementById('currentUserColor').style.backgroundColor = data.color;
        document.getElementById('roomName').textContent = data.roomId;
        showNotification(`Welcome! You are ${data.username}`, 'success');
    };
    
    // User list
    wsManager.onUserList = (userList) => {
        updateUserList(userList);
    };
    
    // Drawing events
    wsManager.onDraw = (operation) => {
        // Skip own ops (already drawn locally)
        if (operation.userId !== wsManager.userId) {
            canvasManager.renderOperation(operation);
        }
        operations.push(operation);
    };
    
    wsManager.onDrawBatch = (events) => {
        events.forEach(event => {
            if (event.data.userId !== wsManager.userId) {
                canvasManager.renderOperation(event.data);
            }
            operations.push(event.data);
        });
    };

    // Live preview (not saved)
    wsManager.onDrawLive = (data) => {
        if (data.userId !== wsManager.userId) {
            canvasManager.renderLiveStroke(data);
        }
    };

    wsManager.onStrokeEnd = (data) => {
        if (window.canvasManager) {
            window.canvasManager.clearLiveLayer(data.userId);
        }
    };
    
    // Undo/Redo
    wsManager.onUndo = (data) => {
        operations.pop();
        canvasManager.redrawCanvas(operations);
    };
    
    wsManager.onRedo = (data) => {
        operations.push(data.operation);
        canvasManager.redrawCanvas(operations);
    };
    
    // Clear
    wsManager.onClear = (data) => {
        operations = [];
        canvasManager.clearCanvas();
        showNotification('Canvas cleared', 'info');
    };
    
    // Cursor
    wsManager.onCursorMove = (data) => {
        updateRemoteCursor(data);
    };
    
    // User join/leave
    wsManager.onUserJoin = (data) => {
        showNotification(`${data.user.username} joined`, 'info');
    };
    
    wsManager.onUserLeave = (data) => {
        removeRemoteCursor(data.userId);
        if (window.canvasManager) {
            window.canvasManager.clearLiveLayer(data.userId);
        }
    };
    
    // State sync
    wsManager.onSyncState = (data) => {
        operations = data.operations;
        canvasManager.redrawCanvas(operations);
        showNotification('Canvas synchronized', 'success');
    };
}

function setupUIEventListeners() {
    // Tool buttons
    document.getElementById('brushBtn').addEventListener('click', () => {
        setActiveTool('brush');
    });
    
    document.getElementById('eraserBtn').addEventListener('click', () => {
        setActiveTool('eraser');
    });
    
    document.getElementById('rectangleBtn').addEventListener('click', () => {
        setActiveTool('rectangle');
    });
    
    document.getElementById('circleBtn').addEventListener('click', () => {
        setActiveTool('circle');
    });
    
    document.getElementById('lineBtn').addEventListener('click', () => {
        setActiveTool('line');
    });
    
    document.getElementById('textBtn').addEventListener('click', () => {
        setActiveTool('text');
        showTextModal();
    });
    
    // Color picker
    document.getElementById('colorPicker').addEventListener('input', (e) => {
        const color = e.target.value;
        canvasManager.setColor(color);
        document.getElementById('colorPreview').style.backgroundColor = color;
    });
    
    // Stroke width
    document.getElementById('strokeWidth').addEventListener('input', (e) => {
        const width = parseInt(e.target.value);
        canvasManager.setWidth(width);
        document.getElementById('widthValue').textContent = width;
    });
    
    // Actions
    document.getElementById('undoBtn').addEventListener('click', () => {
        wsManager.sendUndo();
    });
    
    document.getElementById('redoBtn').addEventListener('click', () => {
        wsManager.sendRedo();
    });
    
    document.getElementById('clearBtn').addEventListener('click', () => {
        showConfirmModal('Are you sure you want to clear the canvas? This action cannot be undone.', () => {
            wsManager.sendClear();
        });
    });
    
    document.getElementById('saveBtn').addEventListener('click', () => {
        saveDrawing();
    });
    
    document.getElementById('loadBtn').addEventListener('click', () => {
        document.getElementById('fileInput').click();
    });
    
    document.getElementById('fileInput').addEventListener('change', (e) => {
        loadDrawing(e.target.files[0]);
    });
    
    // Modal buttons
    document.getElementById('modalConfirm').addEventListener('click', () => {
        if (window.confirmCallback) {
            window.confirmCallback();
        }
        hideConfirmModal();
    });
    
    document.getElementById('modalCancel').addEventListener('click', () => {
        hideConfirmModal();
    });
    
    document.getElementById('textConfirm').addEventListener('click', () => {
        const text = document.getElementById('textInput').value;
        if (text) {
            // Add text on next canvas click
            window.pendingText = text;
        }
        hideTextModal();
    });
    
    document.getElementById('textCancel').addEventListener('click', () => {
        hideTextModal();
    });
}

function setupKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
        // Ctrl+Z - Undo
        if (e.ctrlKey && e.key === 'z') {
            e.preventDefault();
            wsManager.sendUndo();
        }
        
        // Ctrl+Y - Redo
        if (e.ctrlKey && e.key === 'y') {
            e.preventDefault();
            wsManager.sendRedo();
        }
        
        // Tool shortcuts
        if (e.key === 'b' || e.key === 'B') {
            setActiveTool('brush');
        }
        if (e.key === 'e' || e.key === 'E') {
            setActiveTool('eraser');
        }
        if (e.key === 'r' || e.key === 'R') {
            setActiveTool('rectangle');
        }
        if (e.key === 'c' || e.key === 'C') {
            setActiveTool('circle');
        }
        if (e.key === 'l' || e.key === 'L') {
            setActiveTool('line');
        }
        if (e.key === 't' || e.key === 'T') {
            setActiveTool('text');
            showTextModal();
        }
    });
}

function setActiveTool(tool) {
    // Clear active state
    document.querySelectorAll('.tool-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    
    // Set selected tool active
    const toolMap = {
        'brush': 'brushBtn',
        'eraser': 'eraserBtn',
        'rectangle': 'rectangleBtn',
        'circle': 'circleBtn',
        'line': 'lineBtn',
        'text': 'textBtn'
    };
    
    const btnId = toolMap[tool];
    if (btnId) {
        document.getElementById(btnId).classList.add('active');
    }
    
    canvasManager.setTool(tool);
}

function updateConnectionStatus(connected) {
    const statusEl = document.getElementById('connectionStatus');
    const statusText = statusEl.querySelector('.status-text');
    
    if (connected) {
        statusEl.classList.remove('disconnected');
        statusEl.classList.add('connected');
        statusText.textContent = 'Connected';
    } else {
        statusEl.classList.remove('connected');
        statusEl.classList.add('disconnected');
        statusText.textContent = 'Disconnected';
    }
}

function updateUserList(userList) {
    const userListEl = document.getElementById('userList');
    const userCountEl = document.getElementById('userCount');
    
    userCountEl.textContent = userList.length;
    
    userListEl.innerHTML = '';
    
    userList.forEach(user => {
        const userItem = document.createElement('div');
        userItem.className = 'user-item';
        userItem.innerHTML = `
            <span class="user-color-indicator" style="background-color: ${user.color};"></span>
            <span class="username">${user.username}</span>
        `;
        userListEl.appendChild(userItem);
    });
}

function updateRemoteCursor(data) {
    const cursorsLayer = document.getElementById('cursors');
    
    let cursor = remoteCursors.get(data.userId);
    
    if (!cursor) {
        cursor = document.createElement('div');
        cursor.className = 'remote-cursor';
        cursor.innerHTML = `
            <div class="cursor-dot" style="background-color: ${data.color};"></div>
            <div class="cursor-label">${data.username}</div>
        `;
        cursorsLayer.appendChild(cursor);
        remoteCursors.set(data.userId, cursor);
    }
    
    cursor.style.left = data.x + 'px';
    cursor.style.top = data.y + 'px';
    
    // Auto-hide cursor after 2 seconds of inactivity
    clearTimeout(cursor.hideTimeout);
    cursor.style.display = 'block';
    cursor.hideTimeout = setTimeout(() => {
        cursor.style.display = 'none';
    }, 2000);
}

function removeRemoteCursor(userId) {
    const cursor = remoteCursors.get(userId);
    if (cursor) {
        cursor.remove();
        remoteCursors.delete(userId);
    }
}

function showConfirmModal(message, callback) {
    const modal = document.getElementById('confirmModal');
    const messageEl = document.getElementById('modalMessage');
    
    // Store focus and move focus into modal
    lastFocusedElement = document.activeElement;
    messageEl.textContent = message;
    window.confirmCallback = callback;
    
    modal.classList.add('active');
    modal.setAttribute('aria-hidden', 'false');
    // Inert main content
    document.querySelector('.container')?.setAttribute('inert', '');
    // Focus confirm button
    document.getElementById('modalConfirm')?.focus();
}

function hideConfirmModal() {
    const modal = document.getElementById('confirmModal');
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
    window.confirmCallback = null;
    document.querySelector('.container')?.removeAttribute('inert');
    // Restore focus if element still in DOM
    if (lastFocusedElement && document.body.contains(lastFocusedElement)) {
        lastFocusedElement.focus();
    }
}

function showTextModal() {
    const modal = document.getElementById('textModal');
    const input = document.getElementById('textInput');
    
    input.value = '';
    lastFocusedElement = document.activeElement;
    modal.classList.add('active');
    modal.setAttribute('aria-hidden', 'false');
    document.querySelector('.container')?.setAttribute('inert', '');
    input.focus();
}

function hideTextModal() {
    const modal = document.getElementById('textModal');
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
    document.querySelector('.container')?.removeAttribute('inert');
    if (lastFocusedElement && document.body.contains(lastFocusedElement)) {
        lastFocusedElement.focus();
    }
}

function showNotification(message, type = 'info') {
    console.log(`[${type.toUpperCase()}] ${message}`);
    // Placeholder for toasts
}

function saveDrawing() {
    const data = {
        operations: operations,
        timestamp: Date.now(),
        roomId: wsManager.roomId
    };
    
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement('a');
    a.href = url;
    a.download = `canvas-${wsManager.roomId}-${Date.now()}.json`;
    a.click();
    
    URL.revokeObjectURL(url);
    showNotification('Drawing saved', 'success');
}

function loadDrawing(file) {
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const data = JSON.parse(e.target.result);
            
            if (data.operations && Array.isArray(data.operations)) {
                operations = data.operations;
                canvasManager.redrawCanvas(operations);
                showNotification('Drawing loaded', 'success');
            } else {
                showNotification('Invalid file format', 'error');
            }
        } catch (error) {
            console.error('Error loading file:', error);
            showNotification('Error loading file', 'error');
        }
    };
    reader.readAsText(file);
}

// Global functions for performance metrics
window.updateFPS = (fps) => {
    const fpsEl = document.getElementById('fpsValue');
    if (fpsEl) {
        fpsEl.textContent = fps;
    }
};

window.updateLatency = (latency) => {
    const latencyEl = document.getElementById('latencyValue');
    if (latencyEl) {
        latencyEl.textContent = latency;
    }
};
