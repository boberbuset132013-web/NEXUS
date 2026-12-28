import os
import time
import uuid
import asyncio
import base64
from typing import Dict, Any
from urllib.parse import urlparse

import gradio as gr
import spaces
from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from playwright.async_api import async_playwright

NODE_TOKEN = os.environ.get("NEXUS_NODE_TOKEN", "")
CHROMIUM = os.environ.get("CHROMIUM_PATH", "/usr/bin/chromium")
MAX_SESSIONS = max(1, min(int(os.environ.get("NEXUS_MAX_SESSIONS", "1")), 4))
SESSION_TTL = max(60, int(os.environ.get("NEXUS_SESSION_TTL", "3600")))
playwright = None
browser = None
sessions: Dict[str, Dict[str, Any]] = {}
lock = asyncio.Lock()


class NavigateBody(BaseModel):
    url: str = Field(min_length=8, max_length=2048)


class InputBody(BaseModel):
    action: str
    x: float | None = None
    y: float | None = None
    button: str = "left"
    key: str | None = Field(default=None, max_length=40)
    text: str | None = Field(default=None, max_length=2000)
    delta_x: float = 0
    delta_y: float = 0


@spaces.GPU
def gpu_test():
    """ZeroGPU smoke test only. Chromium sessions use CPU, not the GPU."""
    import torch
    device = "cuda" if torch.cuda.is_available() else "cpu"
    value = torch.ones((8, 8), device=device).sum().item()
    return {"gpu_available": torch.cuda.is_available(), "device": device, "test_sum": value}


def require_token(authorization: str):
    if not NODE_TOKEN:
        raise HTTPException(503, "NEXUS_NODE_TOKEN is not configured in Space secrets")
    if authorization != f"Bearer {NODE_TOKEN}":
        raise HTTPException(401, "Invalid node token")


def get_session(sid: str):
    item = sessions.get(sid)
    if not item:
        raise HTTPException(404, "Session not found or Space restarted")
    item["last_seen"] = time.time()
    return item


def validate_target(target: str):
    parsed = urlparse(target)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise HTTPException(400, "Only absolute http:// and https:// URLs are allowed")


async def get_browser():
    global playwright, browser
    if browser and browser.is_connected():
        return browser
    if not os.path.exists(CHROMIUM):
        raise RuntimeError(f"Chromium not found at {CHROMIUM}")
    playwright = await async_playwright().start()
    browser = await playwright.chromium.launch(
        executable_path=CHROMIUM,
        headless=True,
        args=[
            "--no-sandbox", "--disable-dev-shm-usage",
            "--disable-background-networking", "--disable-extensions",
            "--disable-sync", "--no-first-run", "--disable-gpu",
            "--disable-features=Translate,BackForwardCache",
        ],
    )
    return browser


async def cleanup_expired():
    while True:
        await asyncio.sleep(20)
        now = time.time()
        async with lock:
            expired = [sid for sid, item in sessions.items()
                       if now - item["last_seen"] > SESSION_TTL]
            for sid in expired:
                item = sessions.pop(sid)
                try:
                    await item["context"].close()
                except Exception:
                    pass


api = FastAPI(title="NEXUS Browser Node", version="0.2.0")


@api.on_event("startup")
async def startup():
    asyncio.create_task(cleanup_expired())


@api.get("/node/health")
async def health():
    return {
        "ok": True, "node": "huggingface-1",
        "active_sessions": len(sessions), "max_sessions": MAX_SESSIONS,
        "chromium": os.path.exists(CHROMIUM),
        "note": "CPU Chromium; sessions are ephemeral and can be lost on Space restart/sleep.",
    }


@api.post("/node/sessions")
async def create_session(authorization: str = Header(default="")):
    require_token(authorization)
    async with lock:
        if len(sessions) >= MAX_SESSIONS:
            raise HTTPException(429, "Node is full")
        try:
            b = await get_browser()
            context = await b.new_context(
                viewport={"width": 1280, "height": 800},
                device_scale_factor=1,
                java_script_enabled=True,
            )
            page = await context.new_page()
            sid = uuid.uuid4().hex[:12]
            sessions[sid] = {
                "context": context, "page": page,
                "created": time.time(), "last_seen": time.time(),
            }
            return {"sessionId": sid, "status": "running", "viewport": {"width": 1280, "height": 800}}
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(500, f"Chromium startup failed: {type(exc).__name__}: {exc}")


@api.get("/node/sessions/{sid}")
async def session_status(sid: str, authorization: str = Header(default="")):
    require_token(authorization)
    item = get_session(sid)
    return {
        "sessionId": sid, "url": item["page"].url,
        "title": await item["page"].title(), "createdAt": item["created"],
    }


@api.post("/node/sessions/{sid}/navigate")
async def navigate(sid: str, body: NavigateBody, authorization: str = Header(default="")):
    require_token(authorization)
    item = get_session(sid)
    validate_target(body.url)
    try:
        await item["page"].goto(body.url, wait_until="domcontentloaded", timeout=30000)
    except Exception as exc:
        # A navigation timeout can happen after the document has loaded.
        if item["page"].url == "about:blank":
            raise HTTPException(502, f"Navigation failed: {type(exc).__name__}")
    return {"url": item["page"].url, "title": await item["page"].title()}


@api.get("/node/sessions/{sid}/screenshot")
async def screenshot(sid: str, authorization: str = Header(default="")):
    require_token(authorization)
    item = get_session(sid)
    try:
        data = await item["page"].screenshot(type="jpeg", quality=60, full_page=False)
    except Exception as exc:
        raise HTTPException(502, f"Screenshot failed: {type(exc).__name__}")
    return JSONResponse({
        "mime": "image/jpeg",
        "image": base64.b64encode(data).decode("ascii"),
        "url": item["page"].url,
        "title": await item["page"].title(),
    })


@api.post("/node/sessions/{sid}/input")
async def send_input(sid: str, body: InputBody, authorization: str = Header(default="")):
    require_token(authorization)
    item = get_session(sid)
    page = item["page"]
    try:
        if body.action == "click":
            if body.x is None or body.y is None:
                raise HTTPException(400, "x and y are required")
            await page.mouse.click(body.x, body.y, button=body.button if body.button in ("left", "right", "middle") else "left")
        elif body.action == "move":
            if body.x is None or body.y is None:
                raise HTTPException(400, "x and y are required")
            await page.mouse.move(body.x, body.y)
        elif body.action == "wheel":
            await page.mouse.wheel(body.delta_x, body.delta_y)
        elif body.action == "type":
            await page.keyboard.type(body.text or "", delay=5)
        elif body.action == "press":
            if not body.key:
                raise HTTPException(400, "key is required")
            await page.keyboard.press(body.key)
        else:
            raise HTTPException(400, "Unsupported input action")
        return {"ok": True}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(502, f"Input failed: {type(exc).__name__}")


@api.delete("/node/sessions/{sid}")
async def delete_session(sid: str, authorization: str = Header(default="")):
    require_token(authorization)
    async with lock:
        item = sessions.pop(sid, None)
        if not item:
            return {"ok": True}
        await item["context"].close()
    return {"ok": True}


demo = gr.Blocks(title="NEXUS Browser Node")
with demo:
    gr.Markdown("# NEXUS — Browser Node")
    gr.Markdown("CPU Chromium / Playwright API. Configure NEXUS_NODE_TOKEN in Space secrets.")
    info = gr.JSON(label="Node configuration")
    refresh = gr.Button("Refresh")
    refresh.click(lambda: {
        "chromium": os.path.exists(CHROMIUM),
        "chromium_path": CHROMIUM,
        "max_sessions": MAX_SESSIONS,
        "active_sessions": len(sessions),
    }, outputs=info)
    gr.Markdown("ZeroGPU check (not used by Chromium):")
    gpu_output = gr.JSON(label="GPU test")
    gpu_button = gr.Button("Run GPU check")
    gpu_button.click(gpu_test, outputs=gpu_output)

app = gr.mount_gradio_app(api, demo, path="/")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "7860")))

