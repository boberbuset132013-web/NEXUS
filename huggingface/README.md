# NEXUS Hugging Face browser node (experimental)

This Space runs headless Chromium through Playwright on CPU. It is not Docker/KasmVNC; the site displays a live-updating screenshot canvas and sends mouse/keyboard events through the Worker.

## 1. Deploy the node to the existing Hugging Face Space

1. Open the Space `kykylakac/NEXUS`.
2. Copy these repository files to the Space root, preserving their filenames:
   - `huggingface/app.py` → `app.py`
   - `huggingface/requirements.txt` → `requirements.txt`
   - `huggingface/packages.txt` → `packages.txt`
3. In Space Settings → Variables and secrets, add secret `NEXUS_NODE_TOKEN`. Generate a long random value and keep it private. Do not commit it to GitHub.
4. Add variable `NEXUS_MAX_SESSIONS=1`.
5. Wait for the Space to rebuild. Its public app URL should respond to `/node/health` with JSON containing `"ok":true`.

## 2. Connect Cloudflare Worker

In the Cloudflare dashboard, open the NEXUS Worker → Settings → Variables and Secrets:

- Add text variable `BROWSER_NODE_URL` containing the Space's public app origin only (for example, the origin shown by the Space's **Embed this Space** panel; no path and no trailing slash).
- Add secret `BROWSER_NODE_TOKEN` with exactly the same value as the Space secret `NEXUS_NODE_TOKEN`.

Save and redeploy the Worker. Then check `https://nexus.kykylakac.workers.dev/api/health`. The response should report `"backend":"huggingface-node"`.

## 3. Browser controls

The site opens a remote Chromium session and renders JPEG screenshots in the browser page. Mouse clicks, wheel scrolling, keyboard input, URL navigation, and a mobile-friendly text-entry field are forwarded to Playwright.

All node management routes except `GET /node/health` require `Authorization: Bearer <NEXUS_NODE_TOKEN>`:

- `POST /node/sessions`
- `GET /node/sessions/{id}`
- `POST /node/sessions/{id}/navigate` with JSON `{"url":"https://example.com"}`
- `GET /node/sessions/{id}/screenshot`
- `POST /node/sessions/{id}/input` with actions `click`, `move`, `wheel`, `type`, `press`
- `DELETE /node/sessions/{id}`

## Limitations

- This is an experimental single-node proof of concept. Keep `NEXUS_MAX_SESSIONS=1` initially.
- Sessions are in memory and are lost when the Space restarts, sleeps, or is stopped.
- Screenshot streaming is less fluid and more bandwidth-intensive than VNC/WebRTC.
- Hugging Face ZeroGPU does not guarantee persistent CPU/RAM capacity; Chromium uses CPU, not GPU.
- Do not claim capacity for 100 users until concurrency and memory use have been measured under real load.
