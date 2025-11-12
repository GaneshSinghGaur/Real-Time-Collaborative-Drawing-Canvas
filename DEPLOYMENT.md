# Deployment Guide

Comprehensive steps to deploy the Real-Time Collaborative Drawing Canvas with the backend (Node.js + Socket.io) on Render and the static frontend on Vercel.

---
## 1. Overview
The project has two parts:
- Server (`server/`): Express + Socket.io, maintains room state, batching, undo/redo.
- Client (`client/`): Static HTML/CSS/JS using HTML5 Canvas and a WebSocket connection to the server.

Deployment strategy:
- Render hosts the server as a Node Web Service.
- Vercel hosts the static client.
- Client points to the Render server URL for Socket.io.

---
## 2. Prerequisites
- GitHub repository with the full project.
- Render account.
- Vercel account.
- Node.js defined in `package.json` (already present).

---
## 3. Prepare the Codebase
1. Ensure project structure:
```
/ (repo root)
├─ server/
├─ client/
├─ package.json
├─ vercel.json
```
2. In `client/websocket.js`, replace the hardcoded development URL:
```javascript
// Development (original)
const serverUrl = 'http://localhost:5000';

// Production suggestion (Render URL once known)
const serverUrl = window.SOCKET_SERVER_URL || 'https://YOUR-RENDER-APP.onrender.com';
```
3. Optionally create `client/config.js`:
```javascript
window.SOCKET_SERVER_URL = 'https://YOUR-RENDER-APP.onrender.com';
```
And include it before `websocket.js` in `index.html`:
```html
<script src="config.js"></script>
<script src="websocket.js"></script>
```
4. Replace local Socket.io script tag in `client/index.html`:
```html
<!-- Development -->
<script src="http://localhost:5000/socket.io/socket.io.js"></script>

<!-- Production (recommended CDN) -->
<script src="https://cdn.socket.io/4.6.1/socket.io.min.js" integrity="sha384-" crossorigin="anonymous"></script>
```
Using the CDN avoids mixed-content issues.

---
## 4. Deploy the Server on Render
1. Push changes to GitHub.
2. In Render: New → Web Service → Select repository.
3. Settings:
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Region: closest to users (optional)
4. Environment Vars:
   - `PORT` is injected automatically by Render; your code uses `process.env.PORT || 5000` so no action needed.
5. Create the service and wait for build.
6. Note the public URL (e.g. `https://real-time-canvas.onrender.com`).

### Verify Server
Visit:
```
https://real-time-canvas.onrender.com/health
```
Expect JSON: `{ status: 'ok', ... }`

---
## 5. Deploy the Client on Vercel
1. In Vercel: Import the same repository.
2. Framework Preset: "Other".
3. Settings:
  - Install Command: `npm install` (default is fine)
  - Build Command: `echo "No build needed"`
  - Root Directory: `/` (repo root)
  - Output Directory: `client`
4. Ensure `vercel.json` exists:
```json
{
  "version": 2,
  "builds": [ { "src": "client/**", "use": "@vercel/static" } ],
  "routes": [ { "src": "/(.*)", "dest": "/client/$1" } ]
}
```
5. Deploy and get URL (e.g. `https://real-time-canvas.vercel.app`).

Alternative (project rooted at `client/`): Set Project Root to `client`, then you can leave Output Directory blank. Remove/ignore `vercel.json` in that mode.

---
## 6. Wire Client to Server
In production build (or branch), set:
```javascript
const serverUrl = 'https://real-time-canvas.onrender.com';
```
Or use `config.js` technique. Confirm that `websocket.js` uses this value.

---
## 7. End-to-End Test
1. Open Vercel URL in two tabs.
2. Confirm console logs: `Connecting to server...` then `Connected to server`.
3. Draw in one tab; changes appear in the other.
4. Use `?room=testroom` on both tabs to verify isolation works.

Example:
```
https://real-time-canvas.vercel.app?room=team-a
https://real-time-canvas.vercel.app?room=team-b
```

---
## 7.1 Platform Settings Summary (Copy/Paste)

Render (Server)
- Service Type: Web Service
- Environment: Node
- Root Directory: `/` (repo root)
- Build Command: `npm install`
- Start Command: `npm start`
- Health Check Path: `/health` (optional but recommended)
- Environment Variables: (none required; `PORT` is provided by Render)
- Auto Deploy: On (e.g., from `main`)

Vercel (Client)
- Framework Preset: Other
- Root Directory: `/` (repo root)  — or set Project Root to `client/`
- Install Command: `npm install` (default)
- Build Command: `echo "No build needed"`
- Output Directory: `client`
- Environment Variables: N/A (static). For runtime socket URL use a `config.js` file if needed.

---
## 8. Multi-Room Behavior
Rooms are determined by query param `room`. Users in different rooms see different canvases. Server stores separate histories per room in memory.

---
## 9. Common Issues & Fixes
| Issue | Symptom | Fix |
|-------|---------|-----|
| Mixed Content | Console warnings; socket fails | Use HTTPS for server URL and CDN Socket.io script |
| CORS Blocked | Connection error in console | Ensure Socket.io `cors: { origin: '*' }` or restrict to Vercel domain |
| Wrong serverUrl | Client still points to localhost | Update `websocket.js` or config.js and redeploy |
| Cold Starts | Initial delay connecting | Upgrade Render plan or add keep-alive pings |
| Version Mismatch | Socket errors | Use same major version (4.x) on client and server |
| No Health | `/health` returns 500 | Check server logs on Render dashboard |

---
## 10.1 Expected Outputs & Logs

Render (Server)
- Logs after deploy should include lines similar to:
  - `Server running on http://localhost:XXXX`
  - `WebSocket server ready`
- Health endpoint response:
  ```json
  { "status": "ok", "timestamp": "2025-11-10T12:34:56.789Z" }
  ```

Vercel (Client)
- Deployment output lists files under `client/` as the published assets.
- Visiting your Vercel URL serves `client/index.html`.
- Browser console after load should show:
  - `Connecting to server...`
  - `Connected to server`

---
## 10. Optional Enhancements
- Dynamic URL selection:
```javascript
const serverUrl = location.hostname.includes('vercel.app')
  ? 'https://real-time-canvas.onrender.com'
  : 'http://localhost:5000';
```
- Restrict CORS:
```javascript
const io = new Server(server, {
  cors: { origin: ['https://real-time-canvas.vercel.app'] }
});
```
- Add persistence (Redis/DB) for operation history to survive restarts.
- Add rate limiting (e.g., express middleware or Socket.io message counters).

---
## 11. Rolling Updates
1. Commit changes.
2. Push to main (if auto-deploy enabled both services rebuild).
3. Server deploy completes → client deploy picks new code.
4. If changing server URL, deploy server first, then client.

---
## 12. Scaling Considerations
- Multiple server instances require a Socket.io adapter (Redis) for shared rooms.
- Persistence layer needed to replay history on new instance joins.
- Add structured logging (pino/winston) for observability.

---
## 13. Verification Checklist
- Health endpoint OK.
- Client loads with no console errors.
- WebSocket connects (user-assigned event received).
- Draw sync across tabs.
- Undo/redo works globally.
- Room isolation verified.
- Ping value updates.

---
## 14. Local Development Commands
```bash
npm install
npm start          # Run server only on localhost:5000
npm run dev:full   # Run server + live static client (port 5500)
```

---
## 15. Troubleshooting (Windows Port Kill)
If port 5000 is stuck:
```powershell
Get-NetTCPConnection -LocalPort 5000 | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```

---
## 16. Final Production Switch
- Replace development Socket.io script tag with CDN.
- Set correct Render URL in `websocket.js` or `config.js`.
- Deploy both services.
- Test multi-tab sync and rooms.

---
## 17. Summary
This deployment splits concerns cleanly: Render handles dynamic WebSocket logic and authoritative state; Vercel serves a lightweight static client. The approach enables easy evolution (persistence, scaling, auth) without rearchitecting the front-end.
