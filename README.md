# DocTrack — Multi-User Markdown Note & Wiki Hub

A runnable hackathon starter project with:
- User registration and login (JWT + bcrypt)
- Shared workspace with owner-based document access
- Folders
- Markdown document editor and live preview
- Version history (a snapshot is created whenever a document is saved)
- Version comparison (word-level diff)
- Restore an earlier version (creates a new version; history is preserved)
- Search by title and document content

## Stack
- Frontend: React + Vite, CodeMirror Markdown editor, `marked`
- Backend: Node.js + Express
- Database: SQLite (`better-sqlite3`) for easy local setup
- Authentication: JWT

> The architecture brief listed SQLite/PostgreSQL and CodeMirror/Monaco as alternatives. This runnable version chooses SQLite and CodeMirror so the team can start quickly without configuring a database server. You can migrate to PostgreSQL later.

## Requirements
Install Node.js 20 or newer and VS Code.

## Run locally or share on your local network

Both laptops must be connected to the same Wi-Fi or local network.

## Run the backend
Open a terminal:
```bash
cd backend
npm install
copy .env.example .env
npm run dev
```
On macOS/Linux, use `cp .env.example .env` instead of `copy`.

The backend listens on port `5000` on your laptop. Leave this terminal running.

## Run the frontend
Open a second terminal:
```bash
cd frontend
npm install
npm run dev
```
The frontend listens on port `5173` and proxies API requests to the backend. On your laptop, open `http://localhost:5173`.

To connect from another laptop:
1. On the hosting laptop, run `ipconfig` and find its IPv4 address under the active Wi-Fi/Ethernet adapter (for example, `192.168.1.25`).
2. On the other laptop, open `http://192.168.1.25:5173`, replacing the example address with your hosting laptop's IPv4 address.
3. If Windows Firewall prompts you, allow Node.js on **Private networks**. If it does not prompt and the page cannot be reached, allow inbound connections for Node.js/Vite on TCP port `5173` on your private network.

Keep both terminal processes running. The backend port does not need to be opened on the other laptop because the frontend development server proxies API requests. This is for trusted local-network testing, not public internet hosting.

## First use
1. Register a user.
2. Log in.
3. Create a folder (optional).
4. Create a document and write Markdown.
5. Click **Save**. The first save creates Version 1.
6. Edit and save again to create another version.
7. Open **History**, select two versions to compare, or restore an older version.

## Notes for the hackathon
- This is a working prototype, not a production deployment.
- JWT secret and CORS settings should be hardened before deployment.
- The prototype stores each saved document snapshot. It does not implement simultaneous live co-editing. Real-time collaboration can be added later using WebSockets/Socket.IO and conflict handling.
- Search uses SQLite `LIKE` queries for a simple local demo.
