class DrawingState {
    constructor(maxOperations = 1000) {
        this.maxOperations = maxOperations;
        this.operations = []; // Main operation history
        this.redoStack = []; // Operations that can be redone
        this.nextId = 1; // Monotonic operation id for reference and future selective undo
    }

    // Add a new operation. Any new draw clears the redo stack.
    addOperation(operation) {
        // Validate operation
        if (!this.validateOperation(operation)) {
            console.error('Invalid operation:', operation);
            return false;
        }

        // Add timestamp if not present
        if (!operation.timestamp) {
            operation.timestamp = Date.now();
        }

        // Add to operations
        if (!operation.id) {
            operation.id = this.nextId++;
        }
        this.operations.push(operation);

        // Clear redo stack (new operation invalidates redo history)
        this.redoStack = [];

        // Enforce max capacity
        if (this.operations.length > this.maxOperations) {
            this.operations.shift(); // Remove oldest operation
        }

        return true;
    }

    // Undo last operation. Returns removed op or null.
    undo() {
        if (this.operations.length === 0) {
            return null;
        }

        const operation = this.operations.pop();
        this.redoStack.push(operation);

        return operation;
    }

    // Redo last undone operation. Returns op or null.
    redo() {
        if (this.redoStack.length === 0) {
            return null;
        }

        const operation = this.redoStack.pop();
        // Preserve original id
        this.operations.push(operation);

        return operation;
    }

    // Wipe history and redo stack.
    clear() {
        this.operations = [];
        this.redoStack = [];
    }

    // Return a shallow copy of operations.
    getOperations() {
        return [...this.operations];
    }

    // Count of operations.
    getOperationCount() {
        return this.operations.length;
    }

    // Count of redo items.
    getRedoCount() {
        return this.redoStack.length;
    }

    // Basic validation for an operation object.
    validateOperation(operation) {
        if (!operation || typeof operation !== 'object') {
            return false;
        }

        // Required fields
        if (!operation.type) {
            return false;
        }

        // Validate based on operation type
        switch (operation.type) {
            case 'draw':
                return this.validateDrawOperation(operation);
            case 'clear':
                return true; // Clear operations don't need additional validation
            default:
                console.warn('Unknown operation type:', operation.type);
                return false;
        }
    }

    // Extra checks for draw operations.
    validateDrawOperation(operation) {
        const { data } = operation;
        
        if (!data) {
            return false;
        }

        // Check required fields
        if (!Array.isArray(data.points) || data.points.length === 0) {
            return false;
        }

        // Validate points structure
        for (const point of data.points) {
            if (typeof point.x !== 'number' || typeof point.y !== 'number') {
                return false;
            }
        }

        // Validate color (hex format)
        if (data.color && !/^#[0-9A-Fa-f]{6}$/.test(data.color)) {
            return false;
        }

        // Validate stroke width
        if (data.width && (typeof data.width !== 'number' || data.width < 1 || data.width > 50)) {
            return false;
        }

        // Validate tool type and specific constraints
        const allowedTools = ['brush', 'eraser', 'rectangle', 'circle', 'line', 'text'];
        if (data.tool && !allowedTools.includes(data.tool)) {
            return false;
        }

        // Tool-specific validation
        switch (data.tool) {
            case 'rectangle':
            case 'circle':
            case 'line':
                // Expect exactly two points: start and end
                if (data.points.length !== 2) {
                    return false;
                }
                break;
            case 'text':
                // Expect one anchor point and non-empty text
                if (data.points.length < 1) {
                    return false;
                }
                if (typeof data.text !== 'string' || data.text.trim().length === 0) {
                    return false;
                }
                // Optional: limit text length
                if (data.text.length > 200) {
                    return false;
                }
                break;
            case 'brush':
            case 'eraser':
            default:
                // Freehand can have 1+ points
                if (data.points.length < 1) {
                    return false;
                }
        }

        return true;
    }

    // Summary useful for logging/debugging.
    getSummary() {
        return {
            operationCount: this.operations.length,
            redoCount: this.redoStack.length,
            maxOperations: this.maxOperations,
            canUndo: this.operations.length > 0,
            canRedo: this.redoStack.length > 0
        };
    }

    // Replace operations list during sync.
    setOperations(operations) {
        if (!Array.isArray(operations)) {
            console.error('setOperations requires an array');
            return false;
        }

        // Validate all operations
        for (const op of operations) {
            if (!this.validateOperation(op)) {
                console.error('Invalid operation in setOperations:', op);
                return false;
            }
        }

        this.operations = [...operations];
        this.redoStack = [];
        return true;
    }
}

module.exports = DrawingState;
