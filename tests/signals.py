"""Run against the observed server with GAME_EVENTS=true."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"), headless=True)
    page = browser.new_page(viewport={"width": 360, "height": 780})
    seen = []
    page.on("request", lambda r: seen.append(r.post_data) if r.url.endswith("/signal") else None)
    page.goto("http://127.0.0.1:8080")
    page.wait_for_selector("#share")
    assert not page.is_checked("#share")
    page.evaluate("async () => (await import('/signals.js')).emit('daily')")
    page.wait_for_load_state("networkidle")
    assert len(seen)==1 and seen[0].startswith("ready:"), seen
    page.check("#share")
    with page.expect_response("**/signal") as signal:
        page.evaluate("async () => (await import('/signals.js')).emit('daily')")
    assert signal.value.status == 204 and seen[-1]=='daily'
    page.uncheck("#share")
    page.reload()
    page.evaluate("async () => (await import('/signals.js')).emit('daily')")
    page.wait_for_load_state("networkidle")
    assert seen.count("daily")==1 and not page.is_checked("#share")
    assert page.request.post("http://127.0.0.1:8080/signal",headers={"Content-Type":"application/x-bf-event"},data="score=12").status==400
    assert page.request.get("http://127.0.0.1:8080/metrics").status==404
    print("Opt-in, withdrawal and invalid event rejection verified")
