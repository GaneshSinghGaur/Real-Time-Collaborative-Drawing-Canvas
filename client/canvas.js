/**
 * Canvas drawing logic for tools and rendering.
 */

class CanvasManager {
    constructor(canvasId) {
        this.canvas = document.getElementById(canvasId);
        if (!this.canvas) {
            console.error(`CanvasManager: Canvas element with id '${canvasId}' not found.`);
            return; // Abort initialization gracefully
        }
    // 2D context (willReadFrequently for performance)
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
        this.liveLayersContainer = document.getElementById('liveLayers');
        this.liveLayers = new Map(); // userId -> { canvas, ctx }
        
        // Drawing state
        this.isDrawing = false;
        this.currentTool = 'brush';
        this.currentColor = '#000000';
        this.currentWidth = 5;
        this.currentPoints = [];
    this.livePreviewPoints = [];
    this.livePreviewActive = false;
        
        // Shape drawing state
        this.shapeStartX = 0;
        this.shapeStartY = 0;
        this.tempCanvas = null;
        this.tempCtx = null;
        
        // FPS tracking
        this.lastFrameTime = Date.now();
        this.frameCount = 0;
        this.fps = 0;
        
        // Init
        this.initializeCanvas();
        this.setupEventListeners();
        
        // Start FPS counter
        this.startFPSCounter();
    }
    
    initializeCanvas() {
        // Temp canvas for shape preview (create before resize)
        this.tempCanvas = document.createElement('canvas');
    this.tempCtx = this.tempCanvas.getContext('2d', { willReadFrequently: true });

        // Fit canvas to container
        this.resizeCanvas();
        
        // Default stroke settings
        this.ctx.lineCap = 'round';
        this.ctx.lineJoin = 'round';
    }
    
    resizeCanvas() {
        if (!this.canvas) return;
        const container = this.canvas.parentElement;
        if (!container) return;
        const rect = container.getBoundingClientRect();
        
        // Save current image
        let imageData = null;
        try {
            imageData = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
        } catch (e) {
            // Ignore if empty/tainted
        }
        
        // Resize canvas
        this.canvas.width = rect.width;
        this.canvas.height = rect.height;
        
        // Resize temp canvas
        if (this.tempCanvas) {
            this.tempCanvas.width = rect.width;
            this.tempCanvas.height = rect.height;
        }
        
        // Resize live layers
        this.liveLayers.forEach(layer => {
            layer.canvas.width = rect.width;
            layer.canvas.height = rect.height;
        });
        
        // Restore image
        if (imageData) {
            this.ctx.putImageData(imageData, 0, 0);
        }
        
        // Restore stroke settings
        this.ctx.lineCap = 'round';
        this.ctx.lineJoin = 'round';
    }
    
    setupEventListeners() {
        // Mouse
        this.canvas.addEventListener('mousedown', this.handleMouseDown.bind(this));
        this.canvas.addEventListener('mousemove', this.handleMouseMove.bind(this));
        this.canvas.addEventListener('mouseup', this.handleMouseUp.bind(this));
        this.canvas.addEventListener('mouseleave', this.handleMouseUp.bind(this));
        
        // Touch
        this.canvas.addEventListener('touchstart', this.handleTouchStart.bind(this), { passive: false });
        this.canvas.addEventListener('touchmove', this.handleTouchMove.bind(this), { passive: false });
        this.canvas.addEventListener('touchend', this.handleTouchEnd.bind(this), { passive: false });
        this.canvas.addEventListener('touchcancel', this.handleTouchEnd.bind(this), { passive: false });
        
        // Resize
        window.addEventListener('resize', () => {
            this.resizeCanvas();
        });
    }
    
    // Touch handlers
    handleTouchStart(e) {
        e.preventDefault(); // stop scroll/zoom
        
        if (e.touches.length === 1) {
            const touch = e.touches[0];
            const mouseEvent = new MouseEvent('mousedown', {
                clientX: touch.clientX,
                clientY: touch.clientY
            });
            this.handleMouseDown(mouseEvent);
        }
    }
    
    handleTouchMove(e) {
        e.preventDefault(); // stop scroll
        
        if (e.touches.length === 1) {
            const touch = e.touches[0];
            const mouseEvent = new MouseEvent('mousemove', {
                clientX: touch.clientX,
                clientY: touch.clientY
            });
            this.handleMouseMove(mouseEvent);
        }
    }
    
    handleTouchEnd(e) {
        e.preventDefault();
        
        const mouseEvent = new MouseEvent('mouseup', {
            clientX: 0,
            clientY: 0
        });
        this.handleMouseUp(mouseEvent);
    }
    
    handleMouseDown(e) {
        const pos = this.getMousePos(e);
        
        // Text tool is single click
        if (this.currentTool === 'text') {
            const text = (window.pendingText || '').trim();
            if (text) {
                const data = {
                    points: [pos],
                    color: this.currentColor,
                    width: this.currentWidth,
                    tool: 'text',
                    text: text
                };
                // Draw locally
                this.drawText(data);
                // Send to server
                if (window.wsManager) {
                    window.wsManager.sendDraw(data);
                }
                // Reset text
                window.pendingText = '';
            }
            // Not a drag
            this.isDrawing = false;
            return;
        }
        
        this.isDrawing = true;
        
        if (this.isShapeTool()) {
            // Start point for shape
            this.shapeStartX = pos.x;
            this.shapeStartY = pos.y;
            
            // Snapshot to temp canvas
            this.tempCtx.clearRect(0, 0, this.tempCanvas.width, this.tempCanvas.height);
            this.tempCtx.drawImage(this.canvas, 0, 0);
        } else {
            // Start new path
            this.currentPoints = [pos];
            this.drawPoint(pos);
            this.startLiveStroke(pos);
        }
    }
    
    handleMouseMove(e) {
        const pos = this.getMousePos(e);
        
        // Send cursor (throttled)
        if (window.wsManager) {
            window.wsManager.sendCursorMove(pos.x, pos.y);
        }
        
        if (!this.isDrawing) return;
        
        if (this.isShapeTool()) {
            // Preview shape
            this.previewShape(pos);
        } else {
            // Continue path
            this.currentPoints.push(pos);
            this.drawLine(this.currentPoints[this.currentPoints.length - 2], pos);
            this.addLivePoint(pos);
        }
    }
    
    handleMouseUp(e) {
        if (!this.isDrawing) return;
        
        if (this.isShapeTool()) {
            const pos = this.getMousePos(e);
            this.finalizeShape(pos);
        } else {
            // Finish stroke
            if (this.currentPoints.length > 0) {
                this.emitDrawEvent();
            }
        }
        
        this.isDrawing = false;
        this.currentPoints = [];
        this.endLiveStroke();
    }
    
    getMousePos(e) {
        const rect = this.canvas.getBoundingClientRect();
        return {
            x: e.clientX - rect.left,
            y: e.clientY - rect.top
        };
    }
    
    isShapeTool() {
        return ['rectangle', 'circle', 'line'].includes(this.currentTool);
    }
    
    drawPoint(pos) {
        this.ctx.strokeStyle = this.currentTool === 'eraser' ? '#ffffff' : this.currentColor;
        this.ctx.lineWidth = this.currentWidth;
        this.ctx.globalCompositeOperation = this.currentTool === 'eraser' ? 'destination-out' : 'source-over';
        
        this.ctx.beginPath();
        this.ctx.arc(pos.x, pos.y, this.currentWidth / 2, 0, Math.PI * 2);
        this.ctx.fill();
        
        this.updateFPS();
    }
    
    drawLine(from, to) {
        this.ctx.strokeStyle = this.currentTool === 'eraser' ? '#ffffff' : this.currentColor;
        this.ctx.lineWidth = this.currentWidth;
        this.ctx.globalCompositeOperation = this.currentTool === 'eraser' ? 'destination-out' : 'source-over';
        
        this.ctx.beginPath();
        this.ctx.moveTo(from.x, from.y);
        this.ctx.lineTo(to.x, to.y);
        this.ctx.stroke();
        
        this.updateFPS();
    }
    
    previewShape(endPos) {
        // Restore original canvas
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.ctx.drawImage(this.tempCanvas, 0, 0);
        
        // Draw preview
        this.ctx.strokeStyle = this.currentColor;
        this.ctx.lineWidth = this.currentWidth;
        this.ctx.globalCompositeOperation = 'source-over';
        
        this.ctx.beginPath();
        
        switch (this.currentTool) {
            case 'rectangle':
                const width = endPos.x - this.shapeStartX;
                const height = endPos.y - this.shapeStartY;
                this.ctx.rect(this.shapeStartX, this.shapeStartY, width, height);
                break;
                
            case 'circle':
                const radius = Math.sqrt(
                    Math.pow(endPos.x - this.shapeStartX, 2) +
                    Math.pow(endPos.y - this.shapeStartY, 2)
                );
                this.ctx.arc(this.shapeStartX, this.shapeStartY, radius, 0, Math.PI * 2);
                break;
                
            case 'line':
                this.ctx.moveTo(this.shapeStartX, this.shapeStartY);
                this.ctx.lineTo(endPos.x, endPos.y);
                break;
        }
        
        this.ctx.stroke();
    }
    
    finalizeShape(endPos) {
        // Shape is already drawn on canvas from preview
        // Create points array for the shape
        const points = [
            { x: this.shapeStartX, y: this.shapeStartY },
            { x: endPos.x, y: endPos.y }
        ];
        
        this.currentPoints = points;
        this.emitDrawEvent();
    }
    
    emitDrawEvent() {
        if (window.wsManager && this.currentPoints.length > 0) {
            window.wsManager.sendDraw({
                points: this.currentPoints,
                color: this.currentColor,
                width: this.currentWidth,
                tool: this.currentTool
            });
        }
    }

    // Live preview
    startLiveStroke(pos) {
        this.livePreviewActive = true;
        this.livePreviewPoints = [pos];
        this.sendLiveSegment();
    }

    addLivePoint(pos) {
        if (!this.livePreviewActive) return;
        this.livePreviewPoints.push(pos);
        // Send chunked
        if (this.livePreviewPoints.length >= 3) {
            this.sendLiveSegment();
        }
    }

    sendLiveSegment() {
        if (!window.wsManager || this.livePreviewPoints.length === 0) return;
        window.wsManager.sendDrawLive({
            points: [...this.livePreviewPoints],
            color: this.currentColor,
            width: this.currentWidth,
            tool: this.currentTool
        });
        // Keep last point for continuity
        this.livePreviewPoints = [this.livePreviewPoints[this.livePreviewPoints.length - 1]];
    }

    endLiveStroke() {
        this.livePreviewActive = false;
        this.livePreviewPoints = [];
    }

    // Render others' live preview (overlay)
    renderLiveStroke(data) {
        if (!data || !data.userId || !data.points || data.points.length < 2) return;
        const layer = this.getOrCreateLiveLayer(data.userId);
        const lctx = layer.ctx;
        lctx.save();
        lctx.strokeStyle = data.tool === 'eraser' ? '#ffffff' : data.color;
        lctx.lineWidth = data.width;
        lctx.lineCap = 'round';
        lctx.lineJoin = 'round';
        lctx.globalCompositeOperation = data.tool === 'eraser' ? 'destination-out' : 'source-over';
        lctx.beginPath();
        lctx.moveTo(data.points[0].x, data.points[0].y);
        for (let i = 1; i < data.points.length; i++) {
            lctx.lineTo(data.points[i].x, data.points[i].y);
        }
        lctx.stroke();
        lctx.restore();
    }

    getOrCreateLiveLayer(userId) {
        if (this.liveLayers.has(userId)) return this.liveLayers.get(userId);
        const canvas = document.createElement('canvas');
        canvas.className = 'live-layer-canvas';
        const rect = this.canvas.parentElement.getBoundingClientRect();
        canvas.width = rect.width;
        canvas.height = rect.height;
        const ctx = canvas.getContext('2d');
        this.liveLayersContainer.appendChild(canvas);
        const layer = { canvas, ctx };
        this.liveLayers.set(userId, layer);
        return layer;
    }

    clearLiveLayer(userId) {
        const layer = this.liveLayers.get(userId);
        if (!layer) return;
        layer.ctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
        // Remove layer node
        if (layer.canvas.parentElement) {
            layer.canvas.parentElement.removeChild(layer.canvas);
        }
        this.liveLayers.delete(userId);
    }
    
    // Render server op
    renderOperation(operation) {
        const data = operation.data;
        
        if (!data || !data.points || data.points.length === 0) {
            return;
        }
        
        if (data.tool === 'rectangle') {
            this.drawRectangle(data);
        } else if (data.tool === 'circle') {
            this.drawCircle(data);
        } else if (data.tool === 'line') {
            this.drawStraightLine(data);
        } else if (data.tool === 'text') {
            this.drawText(data);
        } else {
            // Brush or eraser
            this.drawPath(data);
        }
        
        this.updateFPS();
    }
    
    drawPath(data) {
        this.ctx.strokeStyle = data.tool === 'eraser' ? '#ffffff' : data.color;
        this.ctx.lineWidth = data.width;
        this.ctx.globalCompositeOperation = data.tool === 'eraser' ? 'destination-out' : 'source-over';
        this.ctx.lineCap = 'round';
        this.ctx.lineJoin = 'round';

        const pts = data.points;
        if (pts.length === 1) {
            const p = pts[0];
            this.ctx.beginPath();
            this.ctx.arc(p.x, p.y, data.width / 2, 0, Math.PI * 2);
            this.ctx.fill();
            return;
        }

        // Smooth path with quadratic curves
        this.ctx.beginPath();
        this.ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length - 1; i++) {
            const midX = (pts[i].x + pts[i + 1].x) / 2;
            const midY = (pts[i].y + pts[i + 1].y) / 2;
            this.ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
        }
        // Last segment
        this.ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
        this.ctx.stroke();
    }
    
    drawRectangle(data) {
        this.ctx.strokeStyle = data.color;
        this.ctx.lineWidth = data.width;
        this.ctx.globalCompositeOperation = 'source-over';
        
        const start = data.points[0];
        const end = data.points[1];
        const width = end.x - start.x;
        const height = end.y - start.y;
        
        this.ctx.beginPath();
        this.ctx.rect(start.x, start.y, width, height);
        this.ctx.stroke();
    }
    
    drawCircle(data) {
        this.ctx.strokeStyle = data.color;
        this.ctx.lineWidth = data.width;
        this.ctx.globalCompositeOperation = 'source-over';
        
        const start = data.points[0];
        const end = data.points[1];
        const radius = Math.sqrt(
            Math.pow(end.x - start.x, 2) +
            Math.pow(end.y - start.y, 2)
        );
        
        this.ctx.beginPath();
        this.ctx.arc(start.x, start.y, radius, 0, Math.PI * 2);
        this.ctx.stroke();
    }
    
    drawStraightLine(data) {
        this.ctx.strokeStyle = data.color;
        this.ctx.lineWidth = data.width;
        this.ctx.globalCompositeOperation = 'source-over';
        
        const start = data.points[0];
        const end = data.points[1];
        
        this.ctx.beginPath();
        this.ctx.moveTo(start.x, start.y);
        this.ctx.lineTo(end.x, end.y);
        this.ctx.stroke();
    }
    
    drawText(data) {
        this.ctx.fillStyle = data.color;
        this.ctx.font = `${data.width * 4}px sans-serif`;
        this.ctx.globalCompositeOperation = 'source-over';
        
        const pos = data.points[0];
        this.ctx.fillText(data.text || '', pos.x, pos.y);
    }
    
    // Redraw all operations
    redrawCanvas(operations) {
        this.clearCanvas();
        
        for (const operation of operations) {
            this.renderOperation(operation);
        }
    }
    
    clearCanvas() {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
    
    setTool(tool) {
        this.currentTool = tool;
    }
    
    setColor(color) {
        this.currentColor = color;
    }
    
    setWidth(width) {
        this.currentWidth = width;
    }
    
    // FPS counter
    startFPSCounter() {
        setInterval(() => {
            this.fps = this.frameCount;
            this.frameCount = 0;
            
            if (window.updateFPS) {
                window.updateFPS(this.fps);
            }
        }, 1000);
    }
    
    updateFPS() {
        this.frameCount++;
    }
    
    getFPS() {
        return this.fps;
    }
    
    // Export canvas as image
    exportAsImage() {
        return this.canvas.toDataURL('image/png');
    }
    
    // Get canvas dimensions
    getDimensions() {
        return {
            width: this.canvas.width,
            height: this.canvas.height
        };
    }
}
