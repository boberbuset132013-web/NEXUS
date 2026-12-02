# NEXUS Hugging Face browser node (experimental)

This Space is an experimental CPU/Chromium node for NEXUS. It does not use Docker or KasmVNC.

## Setup

1. Keep the existing ZeroGPU Space runtime; do not switch to CPU Basic (the account currently cannot do that without PRO).
2. Add these files at the Space root: app.py, requirements.txt, packages.txt. The files in this folder are the source to copy into the Space root.
3. Add a Space secret named NEXUS_NODE_TOKEN with a long random value. Never commit the token.
4. Keep NEXUS_MAX_SESSIONS=1 initially. Sessions are ephemeral and may stop when the Space sleeps or restarts.

## API

All management endpoints except health require Authorization: Bearer <NEXUS_NODE_TOKEN>.

- GET /node/health
- POST /node/sessions
- GET /node/sessions/{id}
- POST /node/sessions/{id}/navigate with JSON {"url":"https://example.com"}
- GET /node/sessions/{id}/screenshot returns base64 JPEG
- DELETE /node/sessions/{id}

## Limitations

- This is a proof-of-concept browser-control API, not yet wired into the production Cloudflare Worker or existing KasmVNC frontend.
- It uses headless Chromium with Playwright; it does not provide a live VNC/WebSocket desktop stream.
- Sessions are in memory and are lost on Space restart/sleep.
- ZeroGPU does not guarantee persistent CPU/RAM capacity. GPU is not used for browser sessions.
- Do not expose the node publicly until the authenticated Worker-side proxy is implemented.
