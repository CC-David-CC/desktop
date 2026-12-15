"""Exercise promptDesktop with the actual Desktop helpers in isolated Chromium."""
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1] / 'active-system'
app = (root / 'app.js').read_text()
make = next(line for line in app.splitlines() if line.startswith('const make = '))
buttons = app[app.index('function button(label,'):app.index('const desktopMenu=')]

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page = browser.new_page(has_touch=True)
    page.set_default_timeout(3000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda e: errors.append(e.text)
            if e.type == 'error' or 'Form submission canceled' in e.text else None)
    page.route('**/*', lambda r: r.fulfill(content_type='text/html',
               body='<button id="opener">Name project</button>'))
    page.goto('https://desktop.test/')
    page.add_script_tag(content=make + '\n' + buttons)
    page.add_script_tag(path=str(root / 'desktop-apps.js'))
    page.add_script_tag(content="""
        const launch = document.querySelector('#opener');
        launch.onclick = () => {
            window.controller = new AbortController();
            window.trace = {submitted:0, results:[]};
            promptDesktop('Name', {value:'Draft', confirmLabel:'Save', signal:controller.signal})
                .then(result => trace.results.push(result));
        };
        document.addEventListener('submit', () => trace.submitted++, true);
    """)
    opener = page.locator('#opener')
    dialog = page.get_by_role('dialog')
    field = dialog.get_by_role('textbox', name='Name')
    save = dialog.get_by_role('button', name='Save')

    def start():
        opener.click()
        expect(field).to_be_focused()
        assert field.evaluate('e => [e.selectionStart, e.selectionEnd]') == [0, 5]

    def completed(result, submits):
        expect(page.locator('dialog')).to_have_count(0)
        expect(opener).to_be_focused()
        trace = page.evaluate('trace')
        assert trace == dict(submitted=submits, results=[result]), (trace, errors)
        assert not errors, errors

    for action in ('click', 'tap', 'Enter'):
        start()
        field.fill('Proof')
        if action == 'Enter':
            field.press('Enter')
        else:
            getattr(save, action)()
        completed('Proof', 1)

    for action in ('Escape', 'Cancel', 'abort'):
        start()
        if action == 'Escape':
            field.press('Escape')
        elif action == 'Cancel':
            dialog.get_by_role('button', name='Cancel').click()
        else:
            page.evaluate('controller.abort()')
        completed(None, 0)

    # A caller-imposed constraint must run before either kind of submission.
    start()
    field.evaluate("e => e.setCustomValidity('Choose another name')")
    for invoke in (save.click, lambda: field.press('Enter')):
        invoke()
        expect(field).to_be_focused()
        assert page.evaluate('trace') == dict(submitted=0, results=[])
    field.evaluate("e => e.setCustomValidity('')")
    field.fill('Corrected')
    field.press('Enter')
    completed('Corrected', 1)

    # Empty values remain the caller's validation decision, distinct from cancel.
    start()
    field.fill('')
    save.click()
    completed('', 1)
    assert page.evaluate("promptDesktop('Name', {signal:AbortSignal.abort()})") is None
    completed('', 1)
    browser.close()
    print('PASS click, tap, Enter, Escape, Cancel, abort, focus, validation and single submission')
