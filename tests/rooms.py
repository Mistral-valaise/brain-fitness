"""Live multi-game multiplayer, QR code, avatar builder, SSE, reconnect, podium, drain race & wake lock smoke test."""
import json
import os
import urllib.request
from playwright.sync_api import sync_playwright

url = "http://127.0.0.1:8080"
internal_url = f"http://127.0.0.1:{os.getenv('METRICS_PORT', '9091')}"
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"), headless=True)

    def page(locale, width=360):
        p = browser.new_page(
            viewport={"width": width, "height": 820},
            locale=locale,
            color_scheme="dark",
        )
        p.set_default_timeout(9000)
        return p

    a, b = page("de", 360), page("fr", 1280)
    a.add_init_script(
        """window.releases=0
        Object.defineProperty(navigator,'wakeLock',{value:{request:async()=>({release:async()=>{releases++}})}})"""
    )
    a.add_init_script(
        """window.audioPhases = []
        for(const [type,phase] of [[AudioBufferSourceNode,"air"], [OscillatorNode,"tone"]]) {
          const startSource = type.prototype.start
          type.prototype.start = function(...args) {
            window.audioPhases.push(phase)
            return startSource.apply(this, args)
          }
        }"""
    )

    # 1. Breathing wake lock & Web Audio lifecycle check + Footer attribution check
    a.goto(url)
    assert "Mistral N" in a.inner_text("[data-testid=created-by]")
    assert "github.com/Mistral-valaise/brain-fitness" in (
        a.get_attribute("[data-testid=repository-link]", "href") or ""
    )

    a.click("[data-lab=open1]")
    a.click("[data-lab=start]")
    a.click("#tools button")
    assert "A → B → A" in a.inner_text("dialog")
    a.keyboard.press("Escape")
    a.click("#brand")
    a.click(".controls button:last-child")
    a.click("[data-lab=open0]")
    a.evaluate("audioPhases.length = 0")
    for i in range(3):
        a.locator(".steps input").nth(i).fill("1")
    a.click("[data-lab=start]")
    a.click("[data-lab=dim]")
    assert "quiet" in a.get_attribute("body", "class")
    a.wait_for_function("() => audioPhases.length >= 3")
    assert a.evaluate("audioPhases.slice(0,3)") == ["air", "tone", "air"]
    a.click("[data-lab=pause]")
    assert a.evaluate("releases") == 1
    a.click("[data-lab=pause]")
    a.click("#brand")
    assert a.evaluate("releases") == 2
    assert "quiet" not in a.get_attribute("body", "class")

    # 2. Kritzel-style Avatar Builder + Room Creation + QR code + 6-char code
    a.click("[data-room=open]")
    a.click("[data-room=av-random]")
    a.click("[data-room=av-next-body]")
    a.fill("#nickname", "Mila")
    a.click("[data-testid=create-room]")
    a.wait_for_selector("[data-testid=room-code]")
    code = a.inner_text("[data-testid=room-code]").strip()
    assert len(code) == 6
    assert a.locator("[data-testid=invite-qr]").count() == 1

    # Host selects a 2-game playlist: Mental Math (2) + Color Shade (9) on Easy
    a.click("[data-room='preset:single']")  # sets [2]
    a.click("[data-room='toggle-game:9']")  # adds 9 -> [2, 9]
    a.select_option("#opt-diff", "easy")

    # Guest joins via invite link in French (desktop viewport)
    b.goto(a.input_value("#invite"))
    b.fill("#nickname", "Leo")
    b.click("[data-room=join-code]")
    b.wait_for_selector("[data-testid=room-code]")
    assert b.inner_text("[data-testid=room-code]").strip() == code

    # Guest reloads page and verifies seamless sessionStorage auto-reconnect!
    b.reload()
    b.wait_for_selector("[data-testid=room-code]")
    assert b.inner_text("[data-testid=room-code]").strip() == code

    # Host starts multi-game session
    a.click("[data-testid=start-room]")

    # Session 1: 5 Mental Math prompts (shared across DE & FR!)
    for i in range(5):
        a.wait_for_function(
            '(turn)=>document.querySelector(".task-meta")?.innerText.includes(turn)',
            arg=f"{i + 1} / 5",
        )
        b.wait_for_function(
            '(turn)=>document.querySelector(".task-meta")?.innerText.includes(turn)',
            arg=f"{i + 1} / 5",
        )
        prompt_a = a.inner_text(".room h3.problem-title")
        prompt_b = b.inner_text(".room h3.problem-title")
        assert prompt_a == prompt_b
        parts = prompt_a.split()
        if parts[1] == "+":
            ans = int(parts[0]) + int(parts[2])
        elif parts[1] == "×":
            ans = int(parts[0]) * int(parts[2]) + int(parts[4])
        else:
            ans = int(parts[0]) - int(parts[2])
        for p in (a, b):
            with p.expect_response("**/room"):
                p.click(f"[data-room='pick:{ans}']")

    # Intermission between Session 1 and Session 2 -> Host clicks Next
    a.wait_for_selector("[data-room=next-session]")
    a.click("[data-room=next-session]")

    # Session 2: 5 Color Shade prompts
    for i in range(5):
        a.wait_for_function(
            '(turn)=>document.querySelector(".task-meta")?.innerText.includes(turn)',
            arg=f"{i + 1} / 5",
        )
        b.wait_for_function(
            '(turn)=>document.querySelector(".task-meta")?.innerText.includes(turn)',
            arg=f"{i + 1} / 5",
        )
        for p in (a, b):
            # Pick the unique color tile
            odd_idx = p.evaluate(
                """() => {
                  const tiles = [...document.querySelectorAll('.room .shade-tile')];
                  const bgs = tiles.map(t => t.style.background);
                  return bgs.findIndex(c => bgs.filter(x => x === c).length === 1);
                }"""
            )
            with p.expect_response("**/room"):
                p.click(f"[data-room='pick:{odd_idx}']")

    # Final Podium & multi-game breakdown verified!
    for p in (a, b):
        p.wait_for_selector("[data-testid=podium]")
        assert p.locator("[data-testid=podium-place]").count() == 2
        assert p.locator(".breakdown-table").count() == 1
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")

    b.click("#brand")
    a.click("#brand")

    # 3. GAME-04 two-browser race test: lock drain while Browser A is in a room,
    #    Browser B fails to create a new room with localized notice, Browser A leaves -> safeToRollout=True
    a.click("[data-room=open]")
    a.fill("#nickname", "Mila")
    a.click("[data-testid=create-room]")
    a.wait_for_selector("[data-testid=room-code]")

    lock_req = urllib.request.Request(
        f"{internal_url}/internal/drain/lock",
        b'{"reason":"e2e-race","ttlMs":60000}',
        {"Content-Type": "application/json"},
    )
    lock_state = json.load(urllib.request.urlopen(lock_req, timeout=3))
    assert lock_state["draining"] is True and lock_state["safeToRollout"] is False

    b.goto(url)
    b.click("[data-room=open]")
    b.fill("#nickname", "Leo")
    with b.expect_response("**/room") as resp_info:
        b.click("[data-testid=create-room]")
    assert resp_info.value.status == 503
    assert b.locator("[data-testid=room-code]").count() == 0

    # Browser A still works and can leave explicitly -> safeToRollout becomes True
    a.reload()
    a.wait_for_selector("[data-testid=room-code]")
    a.click("#brand")
    a.wait_for_timeout(200)
    drain_after = json.load(urllib.request.urlopen(f"{internal_url}/internal/drain", timeout=3))
    assert drain_after["draining"] is True and drain_after["safeToRollout"] is True
    urllib.request.urlopen(
        urllib.request.Request(f"{internal_url}/internal/drain/unlock", b"", method="POST"),
        timeout=3,
    ).close()
    print("Multi-game room, QR code, avatar builder, SSE, reconnect, podium, drain race & wake lock passed")
