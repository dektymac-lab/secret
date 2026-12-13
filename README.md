# GRAY SECTOR 2 — automatic 1v1 matchmaking

This bundle removes manual room codes. The game has one **НАЙТИ ИГРУ** button and a cancel button.

## Architecture

- `public/index.html` is the game client.
- `server.js` serves the game and runs the WebSocket matchmaking queue at `/matchmaking`.
- The first queued browser becomes host; the next becomes guest. Their PeerJS IDs are exchanged by the server, then gameplay continues directly over PeerJS/WebRTC.
- No room code is shown to either player.

## Deploy

1. Create a Git repository and upload the contents of this folder (keep `render.yaml` at the repository root).
2. In Render, create a **Blueprint** from that repository and approve the `gray-sector-quick-match` web service.
3. Wait until `/health` reports `{\"ok\":true}`.
4. Open the public `https://....onrender.com` address on both computers. Click **Мультиплеер 1 на 1 → Найти игру**.

Render WebSockets require `wss://` for public HTTPS sites. This project uses the same host for the game page and `/matchmaking`. Keep this as one service instance: the in-memory queue is intentionally single-instance and would need Redis/shared storage before horizontal scaling.

## Local test

`npm install` then `npm start`; open `http://localhost:10000` in two browser profiles. Both need the internet for PeerJS signaling.
