# Real-Time Collaborative Drawing Canvas

A real-time multi-user collaborative whiteboard built with Vanilla JavaScript, HTML5 Canvas, Node.js, and Socket.io. Multiple users can draw together with instant synchronization, global undo/redo, presence indicators, and a clean, framework-free UI.

## Features

- Real-time drawing synchronization across users
- Drawing tools: brush, eraser, rectangle, circle, line, text
- Color picker and stroke width adjustment (1–50px)
- Global undo/redo that affects all connected users
- Live user cursors and presence (unique name and color per user)
- Room-based isolation via URL parameter (?room=your-room)
- Save and load drawings (JSON export/import)
- FPS and ping display in the toolbar
- Optimizations: path smoothing, throttled cursor/live events, 16ms server-side batching

## Tech Stack

### Frontend

- Vanilla JavaScript (no frameworks)
- HTML5 Canvas API (no drawing libraries)
- Accessible UI with keyboard shortcuts

### Backend

- Node.js + Express (static server and health)
- Socket.io (WebSockets for real-time sync)
- In-memory state with server-authoritative history, undo/redo stacks

See `ARCHITECTURE.md` for deeper design details and message flow.

## Setup

### Prerequisites

- Node.js 16+ and npm

### 1) Install dependencies (from repo root)

```bash
npm install
```

### 2) Run locally

Option A — One command (server + client):

```bash
npm run dev:full
```

This starts:

- Backend server on http://localhost:5000
- Static dev server for the client on http://127.0.0.1:5500 (serving files from `client/`)

Option B — Run server only, then open client:

```bash
npm start
```

Then either:

- Use your editor’s “Live Server” to serve `client/` (recommended), or
- Open `client/index.html` directly in a browser.

Note: The client loads Socket.io from http://localhost:5000 and the app connects to that URL by default. Ensure the server is running before opening the client.

## Folder Structure

```
Real-Time Collaborative Drawing Canvas/
├─ client/
│  ├─ index.html        # Main UI (toolbar, canvas, side panel)
│  ├─ style.css         # Styles
│  ├─ main.js           # App orchestration, UI events, shortcuts
│  ├─ canvas.js         # Canvas drawing, rendering, previews
│  └─ websocket.js      # Client-side Socket.io integration
├─ server/
│  ├─ server.js         # Express + Socket.io server, events, batching
│  ├─ rooms.js          # Room join/leave management
│  └─ drawing-state.js  # Validation, history, undo/redo
├─ ARCHITECTURE.md      # Deep dive into design and protocols
├─ DEPLOYMENT.md        # Additional deployment notes
├─ README.md            # This file
├─ package.json         # Scripts and dependencies
└─ vercel.json          # Static client deploy config
```

## Use and Test with Multiple Users

1. Start the app (see Setup above).
2. Open the client in multiple tabs or browsers to simulate multiple users.
3. Try drawing, changing tools, undo/redo, and observe sync across tabs.
4. To isolate groups, add a room to the URL: `?room=team-a`.
   - Example: `http://127.0.0.1:5500/client/index.html?room=team-a`
   - Users in different rooms won’t see each other’s drawings.

## Keyboard Shortcuts

- B = Brush, E = Eraser, R = Rectangle, C = Circle, L = Line, T = Text
- Ctrl+Z = Undo, Ctrl+Y = Redo

## Saving and Loading

- Save: Exports current operation history to a JSON file
- Load: Imports a saved JSON file (replaces current local canvas)

## Known Limitations

- Server persistence: State is in-memory only; restarting the server clears drawings. Use Save/Load to persist.
- Operation history size: Very large histories can impact redraw performance.
- No authentication/authorization: Anyone with the link can draw.
- Mobile limitations: Performance and text-input UX may vary on low-end devices.
- Single region server: Latency depends on proximity to the server.

## Next Steps

- Optional persistence (database or object storage) with replay on join
- Export as PNG/SVG; shareable links and thumbnails
- Selection/transform and shape edit tools
- Pan/zoom, viewport minimap, and grid/snapping options
- Role-based permissions (view-only, annotate-only)
- Better mobile support and PWA offline mode

## Deployment (Render + Vercel)

- Server: Deploy `server/` to Render as a Web Service. Use `npm install` for build and `npm start` for start. Render will set `PORT`—the server reads it automatically.
- Client: Deploy `client/` to Vercel as a static site (see `vercel.json`). No build step required.
- Client → Server URL: In `client/websocket.js`, set `serverUrl` to your Render service URL (e.g., `https://your-app.onrender.com`).

Tip: Keep a separate branch or commit for production with the correct `serverUrl`.

## License

MIT License

## Author

Ganesh Singh Gaur · Integrated MSc || NIT Rourkela

—

This project uses no frontend frameworks or drawing libraries; it’s an educational, well-structured reference for real-time canvas apps.
