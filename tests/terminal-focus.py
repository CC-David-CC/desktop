"""Check the Desktop side of xterm keyboard ownership without a VM or account."""
from pathlib import Path
from playwright.sync_api import sync_playwright

source = (Path(__file__).resolve().parents[1] / 'active-system/app.js').read_text()
start = source.index('class Desktop {')
desktop = source[start:source.index('\n}\n', start) + 2]

# Exercise the real focus, title drag, window controls, switcher and workspace
# handlers. Only the apps, services and panel layout are test doubles.
fixture = """
const $=(s,root=document)=>root.querySelector(s);
function make(tag,cls='',text=''){
  const node=document.createElement(tag);
  node.className=cls;node.textContent=text;
  return node;
}
function button(label,action,cls){
  const node=make('button',cls,label);
  node.addEventListener('click',action);
  node.setAttribute('aria-label',label);
  return node;
}
const textButton=button,accountWindow=()=>true,accountApp=()=>null,signedInSubject=()=>null;
const displayedWindowTitle=w=>w.app,appIcon=()=>make('span'),applyScreenKeyboardPolicy=()=>{};
const previewApps=new Set(),pendingWebUI=null,hitboxes=false,desktopMenu=[],applicationDisplayNames={};
const panelPins=null,availableApplication=()=>true;
window.owner='member';
const workspaceOwner=()=>window.owner;
const resolution=[1366,810],windowRect=w=>({x:w.x,y:w.y,w:w.w,h:w.h});
const d=window.d=Object.assign(Object.create(Desktop.prototype),{
  root:$('main'),active:1,current:0,config:{workspaceCount:2},initialPins:[],scaleFactor:1,
  windows:['terminal-arm64','files','terminal','qcodex'].map((app,i)=>({
    id:i+1,app,workspace:0,x:i*314,y:90,w:310,h:230
  })),
  bindDocumentTitle(){},fitWindow(){},updateLayout(){},saveLayout(){},scale(){},
  workWidth:()=>1366,panelWidth:()=>0,localLeft:()=>0,localTop:()=>0,positionPopup(){},
  renderPanel(){
    const tasks=make('div','tasks');
    for(const w of this.windows){
      const task=button(w.app,()=>this.showTasks(w.app,[w],task),'task');
      task.dataset.app=w.app;
      tasks.append(task);
    }
    for(const index of [0,1])tasks.append(button('WS'+index,()=>this.switchWorkspace(index)));
    this.root.append(tasks);
  },
  windowContent(w){
    const body=make('div','window-content');
    if(w.app==='files')body.append(make('input'));
    else{
      const shell=make('textarea','xterm-helper-textarea terminal-input');
      shell.interrupts=0;
      shell.addEventListener('keydown',e=>{if(e.ctrlKey&&e.key==='c')shell.interrupts++});
      const screen=make('div','xterm','Shell');
      screen.addEventListener('mousedown',event=>{event.preventDefault();shell.focus()});
      body.append(screen,shell);
      if(w.app==='qcodex')body.append(make('input','filter'));
    }
    return body;
  }
});
d.render();
"""

def prepare(page, errors):
    page.set_default_timeout(3000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_content('''
    <style>
      .window{position:absolute}.window-caption{height:85px}
      .window-controls{position:absolute;top:50px;white-space:nowrap}
      .window-controls button{width:35px;height:25px;overflow:hidden}
      svg{display:none}.resize-handle{height:20px}
    </style>
    <main></main><dialog><input></dialog>
    ''')
    page.add_script_tag(content=desktop + '\n' + fixture)
    assert not errors, errors


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    try:
        page = browser.new_page(viewport={'width': 1366, 'height': 810})
        errors = []
        prepare(page, errors)
        # Signed ARM64 connects its program controls after the field mounts.
        page.evaluate("d.windows[0].ownerSub=window.owner")
        keyboard = page.keyboard
        files = page.locator('[data-window="2"]')
        field = files.locator('input')
        for app in ('terminal-arm64', 'terminal', 'qcodex'):
            win = page.locator(f'[data-app-id="{app}"]')
            shell = win.locator('textarea')
            win.locator('.xterm').click()
            keyboard.type("echo 'first-")
            files.locator('.window-caption').click()
            keyboard.type('AWAY')
            keyboard.press('Control+c')
            assert shell.input_value() == "echo 'first-", app
            assert shell.evaluate('e=>e.interrupts') == 0
            assert not shell.evaluate('e=>document.activeElement===e')

            # A primary click or drag can return from empty desktop focus.
            # Neither may take over an unrelated field (checked below).
            for offset in (0, 22):
                caption = win.locator('.window-caption').bounding_box()
                page.mouse.move(caption['x']+30, caption['y']+20)
                page.mouse.down()
                if offset:
                    page.mouse.move(caption['x']+30+offset, caption['y']+32)
                page.mouse.up()
                keyboard.type('R')
                assert shell.input_value() == "echo 'first-R", app
                keyboard.press('Backspace')
                files.locator('.window-caption').click()

            win.locator('.xterm').click()
            files.locator('.resize-handle').click()
            keyboard.press('Control+c')
            assert shell.evaluate('e=>e.interrupts') == 0
            field.click()
            field.fill('')
            shell.focus()  # A late startup attempt cannot take focus.
            assert field.evaluate('e=>document.activeElement===e')
            # Reach the input via normal keyboard traversal of an inactive
            # terminal. Tab must re-enable it before choosing the next field.
            win.locator('[title="Close"]').focus()
            keyboard.press('Tab')
            assert shell.evaluate('e=>document.activeElement===e')
            field.click()
            caption = win.locator('.window-caption').bounding_box()
            page.mouse.move(caption['x']+30, caption['y']+20)
            page.mouse.down()
            page.mouse.move(caption['x']+35, caption['y']+25)
            page.mouse.up()
            keyboard.type('Files')
            keyboard.press('Control+c')
            assert field.input_value() == 'Files'
            assert shell.evaluate('e=>e.interrupts') == 0

            win.locator('.xterm').click()
            page.locator('[aria-label="WS1"]').click()
            keyboard.type('AWAY2')
            page.locator('[aria-label="WS0"]').click()
            keyboard.type('Q')
            page.wait_for_timeout(80)
            keyboard.type('R')
            assert shell.input_value() == "echo 'first-QR", app

            win.locator('[title="Minimize"]').click()
            page.locator(f'.task[data-app="{app}"]').click()
            page.locator('.task-preview').click()
            keyboard.type('U')
            keyboard.press('Control+c')
            assert shell.input_value() == "echo 'first-QRU", app
            assert shell.evaluate('e=>e.interrupts') == 1
            win.locator('.window-maximize').click()
            keyboard.type('M')
            win.locator('.window-maximize').click()
            keyboard.type('R')
            assert shell.input_value() == "echo 'first-QRUMR"
            win.locator('.window-layout').click()
            page.get_by_text('Left half', exact=True).click()
            keyboard.type('L')
            assert shell.input_value() == "echo 'first-QRUMRL"
            # A focus claim by a real field, a dialog, or a replaced view wins.
            field.focus()
            page.evaluate('d.restoreWorkspaceInput()')
            assert field.evaluate('e=>document.activeElement===e')
            page.evaluate("document.querySelector('dialog').showModal();d.restoreWorkspaceInput()")
            assert page.evaluate("document.activeElement.closest('dialog')!==null")
            page.evaluate("document.querySelector('dialog').close()")
            for prop in ('owner', 'view', 'account'):
                win.evaluate('''(el,prop)=>{
                  const w=d.windows.find(w=>w.id===d.active);
                  const original=w.ownerSub;
                  document.activeElement.blur();
                  if(prop==='owner')w.ownerSub='other';
                  else if(prop==='account')window.owner='other';
                  else el.appView={};
                  d.restoreWorkspaceInput();
                  w.ownerSub=original;window.owner='member';delete el.appView;
                }''', prop)
                assert page.evaluate('document.activeElement===document.body'), prop
            shell.evaluate('e=>{e.replaceWith(e.cloneNode());document.activeElement.blur();d.restoreWorkspaceInput()}')
            assert page.evaluate('document.activeElement===document.body')
            print('PASS', app, 'title, resize, drag, interrupt, return, dialog and replacement')

        page.locator('.filter').click()
        page.locator('[aria-label="WS1"]').click()
        page.locator('[aria-label="WS0"]').click()
        keyboard.type('Search')
        assert page.locator('.filter').input_value() == 'Search'
        assert not errors, errors
        page.close()

        page = browser.new_page(viewport={'width': 390, 'height': 844}, has_touch=True)
        prepare(page, errors)
        assert page.evaluate("matchMedia('(pointer: coarse)').matches")
        win = page.locator('[data-app-id="terminal-arm64"]')
        shell = win.locator('textarea')
        shell.focus()  # Startup focus alone cannot request a touch keyboard.
        page.locator('[aria-label="WS1"]').tap()
        page.locator('[aria-label="WS0"]').tap()
        assert page.evaluate('document.activeElement===document.body')
        win.locator('.xterm').tap()
        page.keyboard.type('phone')
        win.locator('[title="Minimize"]').tap()
        page.locator('.task[data-app="terminal-arm64"]').tap()
        page.locator('.task-preview').tap()
        page.keyboard.type('M')
        page.locator('[aria-label="WS1"]').tap()
        page.locator('[aria-label="WS0"]').tap()
        page.keyboard.type('W')
        assert shell.input_value() == 'phoneMW', shell.input_value()
        print('PASS touch emulation, untouched shell left alone, typed shell restored')
        assert not errors, errors
    finally:
        browser.close()
