"""Live multi-game multiplayer, QR code, avatar builder, SSE, reconnect, podium, drain race & wake lock smoke test."""
import json
import os
import urllib.request
from playwright.sync_api import sync_playwright

url = "http://127.0.0.1:8080"
internal_url = f"http://127.0.0.1:{os.getenv('METRICS_PORT', '9091')}"
drain_auth = {"Authorization": "Bearer " + os.environ["DRAIN_TOKEN"]}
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
    a.clock.install()  # Fast-forward only the browser; real server and SSE stay live.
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

    def assert_idle_presence(selector):
        a.wait_for_selector(selector)
        with a.expect_response(
            lambda response: response.url == f"{url}/room"
            and response.request.post_data_json.get("action") == "poll"
        ) as presence:
            a.clock.fast_forward(31_000)
        assert presence.value.status == 200
        assert presence.value.json()["code"] == code
        a.wait_for_selector(selector)

    # ROOM-06: an actual live SSE client sends a presence poll even when idle.
    assert_idle_presence(".live-badge.on")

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
        if i == 0:
            assert_idle_presence(".live-dot.on")  # Slow thinking during playing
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

    assert_idle_presence("[data-testid=podium]")  # Idle on final standings has no SSE badge
    b.click("#brand")
    a.click("#brand")

    # 3. AC-BF-01..05 two-browser drain race, localized maintenance UI, retry cooldown/recovery,
    #    expired-room reconnect cleanup & keyboard Solo fallback across viewports/themes
    a.click("[data-room=open]")
    a.fill("#nickname", "Mila")
    a.click("[data-testid=create-room]")
    a.wait_for_selector("[data-testid=room-code]")

    lock_req = urllib.request.Request(
        f"{internal_url}/internal/drain/lock",
        b'{"reason":"e2e-race","ttlMs":60000}',
        {"Content-Type": "application/json", **drain_auth},
    )
    lock_state = json.load(urllib.request.urlopen(lock_req, timeout=3))
    assert lock_state["draining"] is True and lock_state["safeToRollout"] is False

    # AC-BF-02: Blocked new room renders 4-locale maintenance UI with Retry and Solo controls
    b.goto(url)
    b.click("[data-room=open]")
    b.fill("#nickname", "Leo")
    with b.expect_response("**/room") as resp_info:
        b.click("[data-testid=create-room]")
    assert resp_info.value.status == 503
    assert b.locator("[data-testid=room-code]").count() == 0
    b.wait_for_selector("[data-testid=maintenance-panel]")
    assert b.locator("[data-testid=maintenance-retry]").is_disabled()
    assert b.locator("[data-testid=maintenance-solo]").is_enabled()

    expected_locales = {
        "de": ("Kurzes Update läuft", "Erneut versuchen", "Solo spielen"),
        "en": ("Brief update in progress", "Retry", "Play solo"),
        "fr": ("Mise à jour en cours", "Réessayer", "Jouer en solo"),
        "es": ("Actualización en curso", "Reintentar", "Jugar solo"),
    }
    for loc, (heading, retry_lbl, solo_lbl) in expected_locales.items():
        b.select_option("header select", loc)
        panel_text = b.inner_text("[data-testid=maintenance-panel]")
        assert heading in panel_text, f"{loc}: missing heading in {panel_text!r}"
        assert retry_lbl in b.inner_text("[data-testid=maintenance-retry]")
        assert solo_lbl in b.inner_text("[data-testid=maintenance-solo]")
        assert b.evaluate("document.documentElement.scrollWidth<=innerWidth")
    b.select_option("header select", "en")

    # AC-BF-04: Client timeout unlock re-enables Retry; retrying during drain re-arms cooldown
    b.wait_for_function(
        "() => !document.querySelector('[data-testid=maintenance-retry]')?.disabled",
        timeout=5000,
    )
    with b.expect_response("**/room") as retry_blocked:
        b.click("[data-testid=maintenance-retry]")
    assert retry_blocked.value.status == 503
    assert b.locator("[data-testid=maintenance-retry]").is_disabled()

    # AC-BF-03: Browser A (active room) reconnects seamlessly during drain and leaves -> safeToRollout=True
    a.reload()
    a.wait_for_selector("[data-testid=room-code]")
    a.click("#brand")
    a.wait_for_timeout(200)
    drain_after = json.load(urllib.request.urlopen(urllib.request.Request(f"{internal_url}/internal/drain", headers=drain_auth), timeout=3))
    assert drain_after["draining"] is True and drain_after["safeToRollout"] is True

    # AC-BF-03: Expired/unknown room session during drain clears session and notifies user
    a.evaluate(
        '() => sessionStorage.setItem("bf-room-session-v1", JSON.stringify({code:"ZZZZ99",token:"expired"}))'
    )
    a.reload()
    a.wait_for_function(
        "() => (document.querySelector('.room-status')?.textContent || '').trim().length > 0"
    )
    assert a.evaluate('() => sessionStorage.getItem("bf-room-session-v1")') is None
    assert a.locator("[data-testid=room-code]").count() == 0

    # AC-BF-05: Keyboard-accessible Solo fallback from maintenance panel (narrow + dark and wide + light)
    a.fill("#nickname", "Mila")
    with a.expect_response("**/room") as resp_a:
        a.click("[data-testid=create-room]")
    assert resp_a.value.status == 503
    a.wait_for_selector("[data-testid=maintenance-panel]")
    assert a.evaluate("document.documentElement.scrollWidth<=innerWidth")
    a.locator("[data-testid=maintenance-solo]").focus()
    a.keyboard.press("Enter")
    a.wait_for_selector("section.panel progress")
    assert a.locator("[data-testid=maintenance-panel]").count() == 0
    assert a.evaluate(
        "() => { const m = document.querySelector('main'); return document.activeElement === m || m.contains(document.activeElement); }"
    )
    assert a.evaluate("document.documentElement.scrollWidth<=innerWidth")

    # Unlock drain -> Browser B waits for cooldown unlock and clicks Retry -> room created, notify("") cleared
    urllib.request.urlopen(
        urllib.request.Request(f"{internal_url}/internal/drain/unlock", b"", headers=drain_auth, method="POST"),
        timeout=3,
    ).close()
    b.wait_for_function(
        "() => !document.querySelector('[data-testid=maintenance-retry]')?.disabled",
        timeout=5000,
    )
    with b.expect_response("**/room") as retry_ok:
        b.click("[data-testid=maintenance-retry]")
    assert retry_ok.value.status == 200
    b.wait_for_selector("[data-testid=room-code]")
    assert b.locator("[data-testid=maintenance-panel]").count() == 0
    assert b.inner_text(".room-status").strip() == ""
    b.click("#brand")
    print("Multi-game room, QR code, avatar builder, SSE, reconnect, podium, drain race, maintenance UX & wake lock passed")
