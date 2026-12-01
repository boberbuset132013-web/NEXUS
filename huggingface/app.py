import shutil
import subprocess

import gradio as gr
import spaces
import torch


def inspect_runtime():
    checks = {
        "Python": shutil.which("python") or "not found",
        "Node.js": shutil.which("node") or "not found",
        "Chromium": (
            shutil.which("chromium")
            or shutil.which("chromium-browser")
            or shutil.which("google-chrome")
            or "not found"
        ),
        "Docker": shutil.which("docker") or "not found",
        "Docker socket": (
            "available" if __import__("os").path.exists("/var/run/docker.sock")
            else "not mounted"
        ),
    }

    node_path = shutil.which("node")
    if node_path:
        try:
            result = subprocess.run(
                [node_path, "-e", "console.log('Node subprocess OK')"],
                capture_output=True,
                text=True,
                timeout=5,
                check=True,
            )
            checks["Python → Node.js"] = result.stdout.strip()
        except Exception as exc:
            checks["Python → Node.js"] = f"failed: {type(exc).__name__}: {exc}"
    else:
        checks["Python → Node.js"] = "not tested: Node.js is missing"

    return "\n".join(f"{name}: {value}" for name, value in checks.items())


@spaces.GPU
def check_gpu():
    try:
        tensor = torch.tensor([0]).cuda()
        return f"GPU available: {tensor.device}"
    except Exception as exc:
        return f"GPU unavailable: {type(exc).__name__}: {exc}"


with gr.Blocks(title="NEXUS · Hugging Face runtime test") as demo:
    gr.Markdown(
        "# NEXUS · Hugging Face test\n"
        "This is a diagnostic Space, not the production browser service. "
        "It checks whether the runtime exposes Node.js, Chromium and Docker."
    )
    runtime_button = gr.Button("Check runtime")
    runtime_output = gr.Textbox(label="Runtime capabilities", lines=8)
    gpu_button = gr.Button("Test ZeroGPU")
    gpu_output = gr.Textbox(label="GPU result")
    runtime_button.click(inspect_runtime, outputs=runtime_output)
    gpu_button.click(check_gpu, outputs=gpu_output)

demo.launch(server_name="0.0.0.0", server_port=7860)
