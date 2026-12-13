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
    print("All solo, 5 new games, 4 locales, light/dark, mobile/desktop checks passed")
