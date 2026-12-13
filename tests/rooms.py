"""Live multiplayer, accessible help and media lifecycle smoke test."""
import os
from playwright.sync_api import sync_playwright

url='http://127.0.0.1:8080'
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM"), headless=True)
    def page(locale):
        p=browser.new_page(viewport={'width':360,'height':800},locale=locale,color_scheme="dark")
        p.set_default_timeout(7000)
        return p
    a,b=page('de'),page('fr')
    a.add_init_script("""window.releases=0
        Object.defineProperty(navigator,'wakeLock',{value:{request:async()=>({release:async()=>{releases++}})}})""")
    a.add_init_script("""window.audioPhases = []
        for(const [type,phase] of [[AudioBufferSourceNode,"air"], [OscillatorNode,"tone"]]) {
          const startSource = type.prototype.start
          type.prototype.start = function(...args) {
            window.audioPhases.push(phase)
            return startSource.apply(this, args)
          }
        }""")
    a.goto(url)
    a.click('[data-lab=open1]')
    a.click('[data-lab=start]')
    a.click('#tools button')
    assert 'A → B → A' in a.inner_text('dialog')
    a.keyboard.press('Escape')
    a.click('#brand')
    a.click('.controls button:last-child')
    a.click('[data-lab=open0]')
    a.evaluate('audioPhases.length = 0')
    for i in range(3):
        a.locator('.steps input').nth(i).fill('1')
    a.click('[data-lab=start]')
    a.click('[data-lab=dim]')
    assert 'quiet' in a.get_attribute('body','class')
    a.wait_for_function('audioPhases.length >= 3')
    assert a.evaluate('audioPhases.slice(0,3)') == ['air','tone','air']
    a.click('[data-lab=pause]')
    assert a.evaluate("releases") == 1
    a.click('[data-lab=pause]')
    a.click('#brand')
    assert a.evaluate("releases") == 2
    assert 'quiet' not in a.get_attribute('body','class')
    a.click('[data-room=open]')
    a.fill('#nickname','Mila')
    a.select_option('#discipline','2')
    a.click('[data-room=enter]')
    b.goto(a.input_value('#invite'))
    b.fill('#nickname','Leo')
    b.click('[data-room=enter]')
    a.click('[data-room=start]')
    for i in range(5):
        a.wait_for_selector('.room .grid')
        b.wait_for_selector('.room .grid')
        assert a.inner_text('.room h3')==b.inner_text('.room h3')
        x,op,y=a.inner_text('.room h3').split()
        answer=int(x)+int(y) if op=='+' else int(x)-int(y)
        for p in (a,b):
            with p.expect_response('**/room'):
                p.click(f'[data-room=pick{answer}]')
            p.wait_for_function('(turn)=>document.querySelector(".room small")?.innerText.includes(turn)',arg=(f'{i+2} / 5' if i<4 else '1 / 5'))
    for p in (a,b):
        assert p.locator('.who').count()==2
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert '100%' in p.inner_text('.standings')
    b.click('#brand')
    a.click('#brand')
    print("Room, two independent languages, level-up, Home, help and wake lock cleanup passed")
