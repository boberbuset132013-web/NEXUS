import os, time, uuid, asyncio, base64
from typing import Dict, Any
import gradio as gr
import spaces
from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import JSONResponse
from playwright.async_api import async_playwright

NODE_TOKEN = os.environ.get("NEXUS_NODE_TOKEN", "")
CHROMIUM = os.environ.get("CHROMIUM_PATH", "/usr/bin/chromium")
MAX_SESSIONS = int(os.environ.get("NEXUS_MAX_SESSIONS", "1"))
SESSION_TTL = int(os.environ.get("NEXUS_SESSION_TTL", "3600"))
playwright = None
browser = None
sessions: Dict[str, Dict[str, Any]] = {}

@spaces.GPU
def gpu_test():
    """Small ZeroGPU smoke test; browser sessions themselves use CPU only."""
    import torch
    device = "cuda" if torch.cuda.is_available() else "cpu"
    value = torch.ones((8, 8), device=device).sum().item()
    return {"gpu_available": torch.cuda.is_available(), "device": device, "test_sum": value}
lock = asyncio.Lock()

def require_token(authorization):
    if not NODE_TOKEN:
        raise HTTPException(503, "NEXUS_NODE_TOKEN is not configured")
    if authorization != f"Bearer {NODE_TOKEN}":
        raise HTTPException(401, "Invalid node token")

async def get_browser():
    global playwright, browser
    if browser and browser.is_connected():
        return browser
    if not os.path.exists(CHROMIUM):
        raise RuntimeError(f"Chromium not found at {CHROMIUM}")
    playwright = await async_playwright().start()
    browser = await playwright.chromium.launch(
        executable_path=CHROMIUM, headless=True,
        args=["--no-sandbox", "--disable-dev-shm-usage",
              "--disable-background-networking", "--disable-extensions",
              "--disable-sync", "--no-first-run"])
    return browser

async def cleanup_expired():
    while True:
        await asyncio.sleep(30)
        now = time.time()
        async with lock:
            expired = [sid for sid, item in sessions.items()
                       if now - item["last_seen"] > SESSION_TTL]
            for sid in expired:
                item = sessions.pop(sid)
                await item["context"].close()

api = FastAPI(title="NEXUS Browser Node", version="0.1.0")

@api.on_event("startup")
async def startup():
    asyncio.create_task(cleanup_expired())

@api.get("/node/health")
async def health():
    return {"ok": True, "node": "huggingface-1",
            "active_sessions": len(sessions), "max_sessions": MAX_SESSIONS,
            "chromium": os.path.exists(CHROMIUM),
            "note": "Space may sleep or restart; sessions are ephemeral."}

@api.post("/node/sessions")
async def create_session(authorization: str = Header(default="")):
    require_token(authorization)
    async with lock:
        if len(sessions) >= MAX_SESSIONS:
            raise HTTPException(429, "Node is full")
        try:
            b = await get_browser()
            context = await b.new_context(viewport={"width": 1280, "height": 800})
            page = await context.new_page()
            sid = uuid.uuid4().hex[:12]
            sessions[sid] = {"context": context, "page": page,
                             "created": time.time(), "last_seen": time.time()}
            return {"sessionId": sid, "status": "running"}
        except Exception as exc:
            raise HTTPException(500, f"Chromium startup failed: {type(exc).__name__}: {exc}")

@api.get("/node/sessions/{sid}")
async def session_status(sid: str, authorization: str = Header(default="")):
    require_token(authorization)
    item = sessions.get(sid)
    if not item:
        raise HTTPException(404, "Session not found")
    item["last_seen"] = time.time()
    return {"sessionId": sid, "url": item["page"].url,
            "title": await item["page"].title(), "createdAt": item["created"]}

@api.post("/node/sessions/{sid}/navigate")
async def navigate(sid: str, body: dict, authorization: str = Header(default="")):
    require_token(authorization)
    item = sessions.get(sid)
    if not item:
        raise HTTPException(404, "Session not found")
    target = str(body.get("url", ""))
    if not target.startswith(("http://", "https://")):
        raise HTTPException(400, "Only http:// and https:// URLs are allowed")
    item["last_seen"] = time.time()
    await item["page"].goto(target, wait_until="domcontentloaded", timeout=30000)
    return {"url": item["page"].url, "title": await item["page"].title()}

@api.get("/node/sessions/{sid}/screenshot")
async def screenshot(sid: str, authorization: str = Header(default="")):
    require_token(authorization)
    item = sessions.get(sid)
    if not item:
        raise HTTPException(404, "Session not found")
    item["last_seen"] = time.time()
    data = await item["page"].screenshot(type="jpeg", quality=65)
    return JSONResponse({"mime": "image/jpeg",
                         "image": base64.b64encode(data).decode("ascii"),
                         "url": item["page"].url})

@api.delete("/node/sessions/{sid}")
async def delete_session(sid: str, authorization: str = Header(default="")):
    require_token(authorization)
    async with lock:
        item = sessions.pop(sid, None)
        if not item:
            raise HTTPException(404, "Session not found")
        await item["context"].close()
    return {"ok": True}

demo = gr.Blocks(title="NEXUS Browser Node")
with demo:
    gr.Markdown("# NEXUS — Browser Node 1")
    gr.Markdown("Experimental Playwright API. Set NEXUS_NODE_TOKEN in Space secrets.")
    info = gr.JSON(label="Node configuration")
    refresh = gr.Button("Refresh")
    refresh.click(lambda: {"chromium": os.path.exists(CHROMIUM),
                           "chromium_path": CHROMIUM,
                           "max_sessions": MAX_SESSIONS}, outputs=info)
    gr.Markdown("ZeroGPU check (not used by Chromium):")
    gpu_output = gr.JSON(label="GPU test")
    gpu_button = gr.Button("Run GPU check")
    gpu_button.click(gpu_test, outputs=gpu_output)

app = gr.mount_gradio_app(api, demo, path="/")
