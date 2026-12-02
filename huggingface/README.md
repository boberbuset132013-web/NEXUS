# NEXUS Hugging Face browser node (experimental)

This Space runs headless Chromium through Playwright on CPU. It is not Docker/KasmVNC and does not provide a continuous VNC stream.

## Deploy to the existing Space

1. Keep the existing ZeroGPU Space runtime; do not switch to CPU Basic.
2. Copy `huggingface/app.py`, `huggingface/requirements.txt`, and `huggingface/packages.txt` to the Space root as `app.py`, `requirements.txt`, and `packages.txt`.
3. In Space Settings → Variables and secrets, add the secret `NEXUS_NODE_TOKEN` with a long random value. Never commit it.
4. Set `NEXUS_MAX_SESSIONS=1` initially. Sessions are in memory and can be lost on restart/sleep.
5. Wait for the Space to rebuild, then check `/node/health`.

## Authenticated API

All endpoints except `GET /node/health` require `Authorization: Bearer <NEXUS_NODE_TOKEN>`.

- `POST /node/sessions` — create a Chromium context.
- `GET /node/sessions/{id}` — current URL/title.
- `POST /node/sessions/{id}/navigate` — JSON `{"url":"https://example.com"}`.
- `GET /node/sessions/{id}/screenshot` — base64 JPEG screenshot.
- `POST /node/sessions/{id}/input` — mouse/keyboard input. Supported actions: `click`, `move`, `wheel`, `type`, `press`.
- `DELETE /node/sessions/{id}` — close context.

## Important current limitation

The authenticated node API is implemented, but the production Cloudflare Worker and NEXUS browser page are not yet connected to it. Do not expect the public site's “Open browser” button to work until that separate Worker/frontend integration and the Cloudflare secrets `BROWSER_NODE_URL` and `BROWSER_NODE_TOKEN` are configured.

ZeroGPU does not provide persistent CPU/RAM capacity; Chromium uses CPU, not the GPU. This is an experimental single-node proof of concept, not a 100-user deployment.
