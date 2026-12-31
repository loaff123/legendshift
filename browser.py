"""Black box subpath tests. Use --live after deployment, with the same staged files."""
import argparse
import re
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import shutil
import subprocess
import threading
from urllib.parse import urljoin
from urllib.request import urlopen
from playwright.sync_api import sync_playwright
from release import ROOT, WEB


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextmanager
def serve(path, live):
    if live:
        yield 'https://loaff123.github.io/legendshift/'
        return
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=path)) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            yield f'http://127.0.0.1:{server.server_port}/legendshift/'
        finally:
            server.shutdown()


def run(browser, base, width, height, folder, axe):
    page = browser.new_page(viewport=dict(width=width, height=height), has_touch=width<=390)
    page.set_default_timeout(8000)
    errors, hits, scans = [], set(), []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type in ('warning','error') else None)
    page.on('requestfailed', lambda r: errors.append((r.url,r.failure)))
    page.on('response',lambda r:hits.add(r.url) if r.ok or r.status==304 else errors.append(r.status))
    loc=page.locator

    def layout():
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')

    def audit(stage):
        if not axe:
            return
        if not page.evaluate("typeof axe === 'object'"):
            page.add_script_tag(path=axe)
        result=page.evaluate("""async () => {
          const a=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})
          return {pass:a.passes.length, review:a.incomplete.flatMap(v=>v.nodes.map(n=>[v.id,n.target[0],n.failureSummary])),
            violations:a.violations.map(v=>[v.id,v.nodes.slice(0,2).map(n=>[n.target,n.failureSummary])])}
        }""")
        review=result.pop('review')
        for rule,target,reason in review:
            assert (stage,rule)==('editor','color-contrast') and target in ('#rules','#data'),target
            # Verify the textarea's opaque colours and hit-test across its surface.
            assert loc(target).evaluate("""e=>{
              e.scrollIntoView({block:'center'})
              const s=getComputedStyle(e),r=e.getBoundingClientRect()
              return s.color===(e.id==='rules'?'rgb(95, 88, 107)':'rgb(18, 47, 41)') && s.backgroundColor==='rgb(255, 255, 255)'
               && [.05,.5,.95].every(i=>[.05,.5,.95].every(j=>
                 document.elementFromPoint(r.left+i*r.width,r.top+j*r.height)===e))
            }""")
            result.setdefault('checkedSeparately',[]).append([rule,target])
        assert not result['violations'],(width,stage,result)
        scans.append([stage,result])

    def save(sel):
        with page.expect_download() as info:
            loc(sel).click()
        return info.value.path().read_bytes()

    def load(data):
        loc('#file').set_input_files(dict(name='input.json',mimeType='application/json',buffer=data))

    page.goto(base,wait_until='networkidle')
    assert loc('html').get_attribute('lang')=='en'
    assert '2 / 50' in loc('#total').inner_text()
    assert {base,*[base+f for f in WEB if f.endswith(('.mjs','.css'))]}<=hits,hits
    def shots(lang):
        page.evaluate("window.scrollTo(0,0)")
        page.mouse.move(0,0)
        layout()
        page.screenshot(animations="disabled",path=folder/f'{width}{lang}.jpg',quality=68,full_page=True)
    shots('')
    audit('default')
    assert save('#csv')==subprocess.check_output(['node','cli.mjs','demo','--csv'],cwd=ROOT)
    raw=save('#save')
    assert json.loads(raw)==json.loads((ROOT/'examples/census.json').read_bytes())
    assert loc('#mapA .tile').count()==50
    assert loc('#mapB .changed').all_text_contents()==['GA','MI']
    assert '0.004' in loc('#detail').inner_text()
    assert '174.8 → 170.2' in loc('.impact').inner_text()
    loc('#mapA .selected').press('ArrowRight')
    assert 'MN' in loc('#detail').inner_text()
    loc('#mapA .selected').press('ArrowLeft')
    assert 'MI' in loc('#detail').inner_text()
    assert loc('#mapA .tile').evaluate_all('els=>new Set(els.map(e=>e.style.gridColumn+","+e.style.gridRow)).size')==50
    loc('#flip').press('Enter')
    assert 'MI' in loc('#view').inner_text()
    assert loc('#mapA .changed').all_text_contents()==['GA']
    assert save('#csv')==subprocess.check_output(['node','cli.mjs','demo','--csv'],cwd=ROOT)
    loc('#mapA button').filter(has_text='GA').press('Space')
    assert '0.07' in loc('#detail').inner_text()
    loc('#flip').click()
    loc('#lang').click()
    assert loc('html').get_attribute('lang')=='zh-CN'
    assert 'GA' in loc('#view').inner_text()
    assert 'GA, MI, SC, TN' in loc('.impact').inner_text()
    shots('-zh')
    audit('alternative')
    loc('#next').click()
    assert '11–20' in loc('#count').inner_text()
    loc('#sort').click()
    loc('#rows button').first.click()
    assert '最优' in loc('#view').inner_text()
    loc('#tie').click()
    tile=loc('#mapA .tile').first
    h=tile.bounding_box()['height']
    tile.hover()
    assert tile.bounding_box()['height']==h
    assert '并列' in loc('#detail').inner_text()
    loc('#flip').click()
    assert '0 / 3' in loc('#total').inner_text()
    loc('#mapA button').last.click()
    assert loc('#flip').is_disabled()
    loc('#m').fill('2')
    assert loc('#csv').is_disabled() and loc('#result').is_hidden()
    loc('#m').press('Enter')
    assert '没有可行' in loc('#alert').inner_text()
    loc('#m').fill('1')
    loc('#apply').click()
    loc('#edit').click()
    layout()
    audit('editor')
    loc('#data').fill('AB,0,1\nAB,0,1')
    loc('#commit').click()
    assert 'ID' in loc('#invalid').inner_text()
    loc('#data').fill('A,-1,-1\nB,1,1')
    loc('#commit').click()
    assert loc('#flip').is_disabled()
    assert len(save('#csv').splitlines())==3
    load(b'{')
    page.wait_for_function("document.querySelector('#alert').textContent.includes('JSON')")
    assert loc('#csv').is_disabled() and loc('#apply').is_disabled() and loc('#edit').is_disabled()
    load(raw)
    page.wait_for_function("document.querySelectorAll('#mapA .tile').length===50")
    assert save('#save')==raw
    stress=subprocess.check_output(['node','benchmark.mjs','--case','422'],cwd=ROOT)
    load(stress)
    page.wait_for_function("document.querySelectorAll('#mapA .tile').length===160")
    layout()
    assert len(save('#csv').splitlines())==161
    loc('#mapB .tile').last.press('Enter')
    assert 'R159' in loc('#detail').inner_text()
    layout()
    page.reload(wait_until='networkidle')
    assert '2 / 50' in loc('#total').inner_text() and loc('html').get_attribute('lang')=='en'
    assert not errors and all(s.startswith(base) for s in hits),(errors,hits)
    print(json.dumps(dict(width=width, height=height, scans=scans, errors=errors,
                          resources=sorted(s[len(base):] for s in hits))),flush=True)
    page.close()
if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('output',type=Path)
    parser.add_argument('--live',action='store_true')
    parser.add_argument('--axe',type=Path)
    args=parser.parse_args()
    args.output.mkdir(exist_ok=True,parents=True)
    target=args.output/'stage'/'legendshift'
    target.mkdir(exist_ok=True,parents=True)
    for f in WEB:
        shutil.copyfile(ROOT/f,target/f)
    assert sorted(p.name for p in target.iterdir())==sorted(WEB)
    with serve(target.parent,args.live) as base,sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=shutil.which('chromium'))
        print('Chromium',b.version,'live' if args.live else 'staged')
        for f in WEB:
            if f=='.nojekyll':
                continue
            with urlopen(urljoin(base, '' if f=='index.html' else f),timeout=20) as r:
                assert r.status==200 and r.read()==(ROOT/f).read_bytes(),(f,r.status)
        for w,h in [(1366,900),(390,844),(320,740),(768,1024)]:
            run(b,base,w,h,args.output,args.axe)
        b.close()
