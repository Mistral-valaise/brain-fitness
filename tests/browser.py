from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(headless=True)
 for width in [360,1280]:
  p=b.new_page(viewport={'width':width,'height':800})
  p.goto('http://127.0.0.1:8080')
  p.set_default_timeout(2500)
  for lang in ['de','en','fr','es']:
   p.select_option('select',lang)
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
   p.click('[data-action=daily]')
   for i in range(15):
    if i<5:
     cells=p.locator('.right').evaluate_all('els=>els.map(e=>e.dataset.cell)')
     p.click('[data-action=hide]')
     for n in cells:p.click('[data-cell="'+n+'"]')
    elif i<10:
     arrows=p.locator('.grid button').all_text_contents()
     p.locator('.grid button').nth(next(k for k,a in enumerate(arrows) if arrows.count(a)==1)).click()
    else:
     a,op,c=p.inner_text('h1').split()
     p.click('[data-cell="%s"]'%(int(a)+int(c) if op=='+' else int(a)-int(c)))
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    p.click('[data-action=next]')
   assert p.inner_text('h1')=='15 / 15'
   p.reload()
   assert p.inner_text('.stats strong')=='100%'
   print(width,lang,flush=True)
