"""Four-language, mobile & desktop solo + new games + studio + footer browser smoke test."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"), headless=True)
    for width in [360, 1280]:
        p = b.new_page(viewport={"width": width, "height": 820})
        p.goto("http://127.0.0.1:8080")
        p.set_default_timeout(3500)
        assert "Mistral N" in p.inner_text("[data-testid=created-by]")
        for lang in ["de", "en", "fr", "es"]:
            p.select_option("header select", lang)
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
            p.click("[data-action=daily]")
            assert p.inner_text("#tools time")
            p.click("#tools button")
            assert p.inner_text("dialog p")
            p.keyboard.press("Escape")
            for i in range(15):
                if i < 5:
                    cells = p.locator(".right").evaluate_all(
                        "els=>els.map(e=>e.dataset.cell)"
                    )
                    p.click("[data-action=hide]")
                    for n in cells:
                        p.click('[data-cell="' + n + '"]')
                elif i < 10:
                    arrows = p.locator(".grid button").all_text_contents()
                    p.locator(".grid button").nth(
                        next(k for k, a in enumerate(arrows) if arrows.count(a) == 1)
                    ).click()
                else:
                    a, op, c = p.inner_text("h1").split()
                    p.click(
                        '[data-cell="%s"]'
                        % (int(a) + int(c) if op == "+" else int(a) - int(c))
                    )
                assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
                p.click("[data-action=next]")
            assert p.inner_text("h1") == "15 / 15"
            p.reload()
            assert p.inner_text(".stats strong") == "100%"
            print(width, lang, flush=True)
            p.click(".controls button:first-child")

            def press(action):
                p.click('[data-studio="' + action + '"]')

            press("sudoku")
            for level in range(3):
                press("level" + str(level))
                assert p.locator(".sudoku button").count() == 81
                assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
                if lang == "de":
                    press("notes")
                    press("num1")
                    assert "1" in p.inner_text(".sudoku .active")
                    press("hint")
                    assert p.inner_text(".sudoku .active").strip().isdigit()
            press("back")

            press("orbit")
            for level in range(3):
                press("level" + str(level))
                assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
                if lang == "de":
                    p.keyboard.press("ArrowLeft")
                    assert p.locator(".fusion button:not(.empty)").count() == 3
                    box = p.locator(".fusion").bounding_box()
                    x, y = box["x"] + 60, box["y"] + 100
                    mass = lambda: sum(
                        int(v or 0)
                        for v in p.locator(".fusion button").all_text_contents()
                    )
                    for dx in [100, -100]:
                        before = mass()
                        p.mouse.move(x, y)
                        p.mouse.down()
                        p.mouse.move(x + dx, y)
                        p.mouse.up()
                        assert mass() - before in [2, 4]
            press("back")

        # Test original extra games (3, 4) + all 5 new games (7..11) + domain filters!
        for dom in ["memory", "focus", "logic", "perception", "all"]:
            p.click(f'[data-filter="{dom}"]')
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")

        for game in [3, 4]:
            p.select_option('[data-level="' + str(game) + '"]', "10")
            p.click('[data-action="' + str(game) + '"]')
            assert p.locator(".grid button").count() == 9
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
            p.click("[data-action=home]")

        # 7: Schulte Grid
        p.click('[data-action="7"]')
        assert p.locator(".g-schulte button").count() == 9
        for num in range(1, 10):
            p.locator(f'.g-schulte button[aria-label="{num}"]').click()
        assert p.locator("[data-action=next]").count() == 1
        p.click("[data-action=home]")

        # 8: Spatial Trail
        p.click('[data-action="8"]')
        p.click("[data-action=hide]")
        assert p.locator(".grid button").count() >= 9
        p.click("[data-action=home]")

        # 9: Color Shade
        p.click('[data-action="9"]')
        assert p.locator(".shade-tile").count() >= 4
        p.click("[data-action=assist]")
        p.locator(".shade-tile").first.click()
        assert p.locator("[data-action=next]").count() == 1
        p.click("[data-action=home]")

        # 10: Reflex Go/No-Go
        p.click('[data-action="10"]')
        assert p.locator(".reflex-cue").count() == 1
        p.locator('[data-cell="1"]').click()
        assert p.locator("[data-action=next]").count() == 1
        p.click("[data-action=home]")

        # 11: Memory Pairs
        p.click('[data-action="11"]')
        p.click("[data-action=hide]")
        assert p.locator(".pair-tile").count() >= 6
        p.click("[data-action=home]")

        def lab(action):
            p.click('[data-lab="' + action + '"]')

        lab("open0")
        lab("preset1")
        assert p.locator(".steps input").nth(3).input_value() == "4"
        lab("start")
        lab("pause")
        lab("stop")
        lab("back")
        for mode in [1, 2]:
            lab("open" + str(mode))
            lab("level3")
            lab("start")
            if mode == 1:
                for _ in range(3):
                    lab("warm")
            for _ in range(10):
                lab("a0")
            assert "/ 10" in p.inner_text("[role=status]")
            assert (
                p.evaluate("k=>localStorage.getItem(k)", f"bf-best-{mode}-3")
                is not None
            )
            lab("back")

        # AC-BF-02 / AC-BF-04 / AC-BF-05 / AC-BF-10:
        # Generic 503 vs draining 503, double-click guard, deliberate retry only,
        # offline response handling, Solo fallback across light/dark + narrow/wide, and navigation cleanup.
        p.select_option("header select", "en")
        p.click("[data-room=open]")
        p.fill("#nickname", "EdgeTester")

        # 1. Generic 503 gateway HTML must NOT render maintenance panel or auto-retry
        req_count = {"n": 0}
        def generic_503(route):
            req_count["n"] += 1
            route.fulfill(status=503, content_type="text/html", body="<h1>503 Bad Gateway</h1>")

        p.route("**/room", generic_503)
        p.click("[data-testid=create-room]")
        p.wait_for_function("() => document.querySelector('.room-status')?.textContent.includes('unavailable')")
        assert p.locator("[data-testid=maintenance-panel]").count() == 0
        p.wait_for_timeout(300)
        assert req_count["n"] == 1
        p.unroute("**/room", generic_503)

        # 2. Offline / aborted response must NOT auto-repeat mutation and must unlock UI
        offline_count = {"n": 0}
        def offline_abort(route):
            offline_count["n"] += 1
            route.abort("internetdisconnected")

        p.route("**/room", offline_abort)
        p.click("[data-testid=create-room]")
        p.wait_for_function("() => document.querySelector('.room-status')?.textContent.includes('connection')")
        assert p.locator("[data-testid=maintenance-panel]").count() == 0
        p.wait_for_timeout(300)
        assert offline_count["n"] == 1
        p.unroute("**/room", offline_abort)

        # 3. Draining 503 JSON payload + double-click guard + deliberate-click-only retry
        drain_calls = {"n": 0}
        def draining_once(route):
            body = route.request.post_data_json or {}
            if body.get("action") == "create":
                drain_calls["n"] += 1
                if drain_calls["n"] == 1:
                    route.fulfill(
                        status=503,
                        content_type="application/json",
                        headers={"Retry-After": "30"},
                        body='{"error":"draining","retryAfterSec":1}',
                    )
                    return
            route.continue_()

        p.route("**/room", draining_once)
        # Double-click create rapidly -> only one request dispatched
        p.evaluate(
            "() => { const b = document.querySelector('[data-testid=create-room]'); b.click(); b.click(); }"
        )
        p.wait_for_selector("[data-testid=maintenance-panel]")
        assert drain_calls["n"] == 1
        assert p.locator("[data-testid=maintenance-retry]").is_disabled()
        # Wait for 1s cooldown unlock -> must NOT auto-retry without deliberate click
        p.wait_for_function(
            "() => !document.querySelector('[data-testid=maintenance-retry]')?.disabled",
            timeout=3000,
        )
        p.wait_for_timeout(200)
        assert drain_calls["n"] == 1
        # Deliberate click succeeds and clears maintenance state + notify("")
        p.click("[data-testid=maintenance-retry]")
        p.wait_for_selector("[data-testid=room-code]")
        assert drain_calls["n"] == 2
        assert p.locator("[data-testid=maintenance-panel]").count() == 0
        assert p.inner_text(".room-status").strip() == ""
        p.unroute("**/room", draining_once)

        # Navigate away cleanly via exit, then verify Solo fallback in BOTH light and dark themes
        p.click("[data-room=exit]")
        p.wait_for_selector("[data-room=open]")

        def always_draining(route):
            route.fulfill(
                status=503,
                content_type="application/json",
                headers={"Retry-After": "30"},
                body='{"error":"draining","retryAfterSec":1}',
            )

        p.route("**/room", always_draining)
        for want_dark in (False, True):
            is_dark = "dark" in (p.get_attribute("body", "class") or "")
            if is_dark != want_dark:
                p.click(".controls button:first-child")
            p.click("[data-room=open]")
            p.fill("#nickname", "SoloFallback")
            p.click("[data-testid=create-room]")
            p.wait_for_selector("[data-testid=maintenance-panel]")
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
            p.click("[data-testid=maintenance-solo]")
            p.wait_for_selector("section.panel progress")
            assert p.locator("[data-testid=maintenance-panel]").count() == 0
            assert p.evaluate(
                "() => { const m = document.querySelector('main'); return document.activeElement === m || m.contains(document.activeElement); }"
            )
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
            p.click("#brand")
            p.wait_for_selector("[data-room=open]")
        p.unroute("**/room", always_draining)
    print("All solo, 5 new games, 4 locales, light/dark, mobile/desktop, and maintenance UX checks passed")
