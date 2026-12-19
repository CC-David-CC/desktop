"""Playwright regression for the Desktop keyboard handoff without any sign-in."""
from pathlib import Path
from playwright.sync_api import sync_playwright

source = (Path(__file__).resolve().parents[1]/'active-system/app.js').read_text()
start = source.index('class Desktop {')
desktop = source[start:source.index('\n}\n',start)+2]
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page()
    page.set_content("""
      <main><section class="window focused" data-window="11" data-app-id="qcodex"><textarea></textarea></section>
      <section class="window" data-window="12" data-app-id="wordcraft"></section></main>
      <button id="away">Away</button><button id="back">Back</button><input id="other">
    """)
    page.add_script_tag(content='const accountWindow=()=>true;\n'+desktop)
    page.evaluate("""()=>{
      const nodes=[...document.querySelectorAll('section')];
      const d=window.d=Object.assign(Object.create(Desktop.prototype),{
        root:document.querySelector('main'),active:11,current:0,windows:[],
        closePopups(){document.activeElement.blur()},
        render(){nodes.forEach(el=>{
          el.hidden=!!this.current;
          el.classList.toggle('focused',el.dataset.window===String(this.active));
        })}
      });
      nodes.forEach(el=>{
        const w={id:Number(el.dataset.window),app:el.dataset.appId,workspace:0};
        d.windows.push(w);
        d.trackWorkspaceInput(w,el);
        el.addEventListener('pointerdown',()=>d.focusWindowInPlace(w,el));
      });
      const f=document.createElement('iframe');
      f.srcdoc='<input type="text">';
      nodes[1].append(f);
      window.restores=0;
      nodes[1].appView={focus(){restores++;f.contentDocument.querySelector('input').focus()}};
      away.onclick=()=>d.switchWorkspace(1);
      back.onclick=()=>d.switchWorkspace(0);
    }""")
    term=page.locator('textarea')
    text=page.frame_locator('iframe').locator('input')
    for target,value in [(term,'terminal'),(text,'document'),(term,'back')]:
        target.click()
        page.locator('#away').click()
        page.locator('#back').click()
        page.wait_for_timeout(100)
        page.keyboard.type(value)
        assert target.input_value().endswith(value)
    assert page.evaluate('restores')==1
    for change in ['other.focus()', 'd.windows[1].launchContext={}', 'document.querySelector("iframe").remove()']:
        text.click()
        page.locator('#away').click()
        page.evaluate('()=>{back.click();'+change+'}')
        page.wait_for_timeout(90)
        assert page.evaluate('restores')==1
    print('PASS restored terminal and document inputs, refused late focus after takeover, replacement or removal')
    browser.close()
