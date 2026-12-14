"""Repeatable Brain Fitness multiplayer demo capture with disposable data (WEB-02, WEB-05)."""
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(os.getenv("PROMO_OUT", ROOT / "scripts/promo/out"))
OUT.mkdir(parents=True, exist_ok=True)
PORT = os.getenv("PROMO_PORT", "18088")
URL = f"http://127.0.0.1:{PORT}"


def wait_ready(url: str) -> None:
    for _ in range(60):
        try:
            with urllib.request.urlopen(f"{url}/healthz", timeout=1) as r:
                if r.status == 200:
                    return
        except Exception:
            time.sleep(0.15)
    raise RuntimeError("Server did not become ready")


def main() -> None:
    env = dict(os.environ, PORT=PORT, METRICS_PORT="19098", WEB_ROOT=str(ROOT / "dist"), TELEMETRY="off")
    server = subprocess.Popen(["node", str(ROOT / "deploy/obs/server.mjs")], cwd=ROOT, env=env)
    try:
        wait_ready(URL)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            ctx_a = browser.new_context(
                viewport={"width": 1280, "height": 720},
                locale="en",
                color_scheme="dark",
                record_video_dir=str(OUT),
                record_video_size={"width": 1280, "height": 720},
            )
            ctx_b = browser.new_context(viewport={"width": 390, "height": 844}, locale="en", color_scheme="dark")
            a, b = ctx_a.new_page(), ctx_b.new_page()
            a.set_default_timeout(10000)
            b.set_default_timeout(10000)

            a.goto(URL)
            a.wait_for_timeout(1200)
            a.screenshot(path=str(OUT / "poster-home.png"))

            # Create multiplayer room with disposable player names
            a.click("[data-room=open]")
            a.wait_for_timeout(700)
            a.click("[data-room=av-random]")
            a.fill("#nickname", "Mila")
            a.click("[data-testid=create-room]")
            a.wait_for_selector("[data-testid=room-code]")
            a.click("[data-room='preset:single']")
            a.select_option("#opt-diff", "easy")
            a.wait_for_timeout(900)
            a.screenshot(path=str(OUT / "poster-lobby.png"))

            # Second browser joins via invite URL
            b.goto(a.input_value("#invite"))
            b.fill("#nickname", "Leo")
            b.click("[data-room=join-code]")
            b.wait_for_selector("[data-testid=room-code]")
            a.wait_for_timeout(1000)

            # Play a synchronized 5-question Mental Math round
            a.click("[data-testid=start-room]")
            for i in range(5):
                a.wait_for_function(
                    '(turn)=>document.querySelector(".task-meta")?.innerText.includes(turn)',
                    arg=f"{i + 1} / 5",
                )
                b.wait_for_function(
                    '(turn)=>document.querySelector(".task-meta")?.innerText.includes(turn)',
                    arg=f"{i + 1} / 5",
                )
                prompt = a.inner_text(".room h3.problem-title")
                parts = prompt.split()
                if parts[1] == "+":
                    ans = int(parts[0]) + int(parts[2])
                elif parts[1] == "×":
                    ans = int(parts[0]) * int(parts[2]) + int(parts[4])
                else:
                    ans = int(parts[0]) - int(parts[2])
                a.wait_for_timeout(650)
                a.click(f"[data-room='pick:{ans}']")
                b.click(f"[data-room='pick:{ans}']")

            a.wait_for_selector("[data-testid=podium]")
            a.wait_for_timeout(2000)
            a.screenshot(path=str(OUT / "poster-podium.png"))

            raw_video = a.video.path()
            ctx_b.close()
            ctx_a.close()
            browser.close()
            target_webm = OUT / "capture.webm"
            Path(raw_video).replace(target_webm)
            print(f"Captured authentic multiplayer session to {target_webm}")
    finally:
        server.terminate()
        server.wait(timeout=5)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"Capture failed: {exc}", file=sys.stderr)
        sys.exit(1)
