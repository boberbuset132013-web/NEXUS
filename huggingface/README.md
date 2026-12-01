---
title: NEXUS Runtime Check
emoji: 🧪
colorFrom: purple
colorTo: blue
sdk: gradio
app_file: app.py
pinned: false
---

# NEXUS · Hugging Face runtime check

This Space is a **diagnostic only**. It checks whether the selected Hugging Face
runtime exposes Python, Node.js, Chromium, Docker, and the Docker socket. It
also runs a small ZeroGPU test.

## Setup

Create a Gradio Space and upload the contents of this directory as its root:
- `app.py`
- `requirements.txt`

Do not select paid hardware for this experiment.

## Important limitations

- Passing the Node.js check only proves that Python can launch a Node.js
  subprocess. It does not prove that the NEXUS backend can run here.
- The current NEXUS browser backend creates per-session Docker containers.
  That requires a usable Docker daemon/socket; a Docker CLI binary alone is
  insufficient.
- A Chromium executable and compatible display/streaming setup are also
  required. This diagnostic does not install or start Chromium.
- ZeroGPU grants temporary GPU access to decorated functions. It is not a
  persistent GPU allocation and does not itself provide a browser host.
- Do not put OAuth secrets, API keys, or other credentials in this Space.

Run **Check runtime** and share the result before attempting to port the
production backend.
