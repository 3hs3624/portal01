"""E02 extension: Project Management and Insight BI recovery files restore into a fresh browser profile.

Profile A builds fixture work through the real apps, makes a recovery file, and profile B (empty storage, same account) restores it.
PM compares every workspace file (project, version history, attached Excel template); BI compares dashboard IDs, data links and rows.
"""
from threading import Thread
from http.server import ThreadingHTTPServer
from pathlib import Path
import base64, json, time
from playwright.sync_api import sync_playwright, expect
from write_studio_blocks import StudioHandler, chromium_executable

USER = 'pm-bi-recovery-user'


def open_app(browser, base, app, route, user=USER):
    c = browser.new_context(viewport={'width': 1450, 'height': 1050}, accept_downloads=True)
    c.route('**/' + route, lambda r: r.fulfill(content_type='text/html', body='<meta charset=utf-8><script>window.__portalAuthenticated=true;window.PortalUserId=' + json.dumps(user) + '</script><iframe src="/portal01/apps/' + app + '/" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>'))
    page = c.new_page(); errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(base + '/' + route); f = page.frame_locator('iframe'); f.locator('#portal-app-tools').wait_for(); fr = page.frames[1]
    if app == 'insight': fr.wait_for_function('()=>storageState.ready')
    return c, page, f, fr, errors


def pm_semantic(w):
    return {'directories': sorted(w['directories']), 'files': sorted((x['path'], x['data']) for x in w['files'])}


def bi_semantic(w):
    return {'dashboards': sorted((d['id'], d['name'], d['dataSource']['id'], json.dumps(d['board'], sort_keys=True)) for d in w['dashboards']),
            'sources': sorted((s['id'], s['name'], json.dumps(s['sheets'], sort_keys=True, ensure_ascii=False)) for s in w['sources'] + w['detached'])}


def make_pm(c, f, fr, errors):
    fr.evaluate('PortalWorkspaceAdapter.prepare()'); f.locator('#btn-new').click(); f.locator('#p-name').fill('복구 대상 프로젝트'); f.locator('#p-client').fill('고객사'); f.locator('#p-start').fill('2026-11-01'); f.locator('#p-end').fill('2026-12-31')
    with c.expect_page() as event: f.locator('#pm-ok').click()
    popup = event.value; popup.on('pageerror', lambda e: errors.append(str(e))); popup.locator('#sample-chip').wait_for(); popup.locator('#sample-chip').click(); popup.locator('#sp-keep').click()
    popup.evaluate('PortalStorageDraft.flush()'); popup.close(); fr.wait_for_function('()=>PortalWorkspaceAdapter.sharedWindows().length===0')
    # An attached WBS Excel template travels as a workspace file (binary kept as base64).
    xlsx = base64.b64encode(b'PK\x03\x04 E02 WBS template fixture').decode()
    fr.evaluate('''async x=>{const w=await PortalWorkspaceAdapter.capture();w.files.push({path:'templates/wbs-template.xlsx',data:x});await PortalWorkspaceAdapter.restore(w)}''', xlsx)
    w = fr.evaluate('PortalWorkspaceAdapter.capture()')
    assert any(x['path'].endswith('.meta.json') for x in w['files']) and any('/snapshots/' in x['path'] for x in w['files']) and any(x['path'] == 'templates/wbs-template.xlsx' for x in w['files']), [x['path'] for x in w['files']]
    return w


def make_bi(fr):
    fr.evaluate("()=>{registerConnectedData('복구 매출',{Sheet1:{columns:['지역','매출','월'],rows:[['서울',120,'2026-10'],['부산',80,'2026-11'],['대구',50,'2026-12']]}},'source-recovery')}")
    fr.wait_for_function("()=>state.connectionId&&connectedData.some(x=>x.name==='복구 매출')")
    fr.evaluate("()=>{saveDashboard('복구 대시보드','E02 fixture',false);storageChanged()}")
    fr.wait_for_function("async()=>{const s=await PagesStorage.handle('load',{id:'browser'});return s.hasWorkspace&&s.workspace.dashboards.some(d=>d.name==='복구 대시보드')}")
    w = fr.evaluate('captureWorkspace()'); d = next(x for x in w['dashboards'] if x['name'] == '복구 대시보드')
    assert d['dataSource']['id'] in {s['id'] for s in w['sources']}, (d['dataSource'], [s['id'] for s in w['sources']])
    return w


def run(base):
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=chromium_executable(), args=['--no-sandbox', '--disable-dev-shm-usage'])
        texts = {}
        for app, unit, slug in [('projects', '프로젝트', 'project-management'), ('insight', '데이터 묶음', 'insight-bi')]:
            ca, pa, fa, fra, errors_a = open_app(b, base, app, app + '-recovery-a')
            source = make_pm(ca, fa, fra, errors_a) if app == 'projects' else make_bi(fra)
            dialog = fa.locator('.studio-storage-dialog'); status = dialog.locator('.portal-cloud-status')
            fa.locator('#portal-cloud-open').click(); expect(dialog).to_be_visible(); dialog.get_by_role('button', name='백업·복구 목록', exact=True).click()
            recovery = dialog.locator('.studio-storage-recovery'); expect(recovery).to_contain_text('아직 만들지 않음'); expect(recovery.locator('.studio-storage-recovery-auto')).to_have_attribute('data-recovery-auto', 'off')
            with pa.expect_download() as event: dialog.get_by_role('button', name='복구본 파일 만들기', exact=True).click()
            assert event.value.suggested_filename.startswith(slug + '-recovery-'), event.value.suggested_filename
            path = Path('work/' + app + '-recovery-package.json').resolve(); event.value.save_as(path); text = path.read_text(); pkg = json.loads(text); texts[app] = text
            assert pkg['format'] == 'portal-recovery-package' and pkg['app'] == app and pkg['workspaceFormat'] == ('wbs-pm-cloud' if app == 'projects' else 'insight-bi-workspace') and USER not in text
            expect(status).to_contain_text('복구본 파일을 만들었습니다 · ' + unit); expect(recovery).to_contain_text(unit)
            assert not errors_a, errors_a; ca.close()

            # Fresh profile, same account: restore through check → compare → apply.
            cb, pb, fb, frb, errors_b = open_app(b, base, app, app + '-recovery-b')
            dialog = fb.locator('.studio-storage-dialog'); status = dialog.locator('.portal-cloud-status')
            fb.locator('#portal-cloud-open').click(); expect(dialog).to_be_visible(); dialog.get_by_role('button', name='백업·복구 목록', exact=True).click()
            before = frb.evaluate('PortalWorkspaceAdapter.capture()' if app == 'projects' else 'captureWorkspace()')
            if app == 'projects':
                # Source unavailable (e.g. folder permission lost): no empty file is made or reported as a backup.
                frb.evaluate('()=>{window.__isEmpty=PortalWorkspaceAdapter.isEmpty;PortalWorkspaceAdapter.isEmpty=()=>true}')
                dialog.get_by_role('button', name='복구본 파일 만들기', exact=True).click(); expect(status).to_contain_text('작업 원본을 읽을 수 없어')
                frb.evaluate('()=>{PortalWorkspaceAdapter.isEmpty=window.__isEmpty}')
            other = 'insight' if app == 'projects' else 'projects'
            if other in texts:
                with pb.expect_file_chooser() as chooser: dialog.get_by_role('button', name='복구본 검사 (적용 안 함)', exact=True).click()
                chooser.value.set_files({'name': 'other-app.json', 'mimeType': 'application/json', 'buffer': texts[other].encode()}); expect(status).to_contain_text('다른 앱')
            tampered = json.loads(text)
            if app == 'projects': tampered['workspace']['files'][0]['data'] = base64.b64encode(b'tampered').decode()
            else: tampered['workspace']['sources'][0]['name'] = '변조'
            with pb.expect_file_chooser() as chooser: dialog.get_by_role('button', name='복구본에서 복원', exact=True).click()
            chooser.value.set_files({'name': 'tampered.json', 'mimeType': 'application/json', 'buffer': json.dumps(tampered, ensure_ascii=False).encode()}); expect(status).to_contain_text('무결성 불일치')
            after_bad = frb.evaluate('PortalWorkspaceAdapter.capture()' if app == 'projects' else 'captureWorkspace()')
            assert (pm_semantic(after_bad) == pm_semantic(before)) if app == 'projects' else (bi_semantic(after_bad) == bi_semantic(before)), 'rejected file must not change work'
            started = time.time()
            with pb.expect_file_chooser() as chooser: dialog.get_by_role('button', name='복구본에서 복원', exact=True).click()
            chooser.value.set_files({'name': path.name, 'mimeType': 'application/json', 'buffer': text.encode()})
            expect(status).to_contain_text('복구본 검사 통과'); dialog.locator('[data-storage-action=apply]').click(); expect(status).to_contain_text('불러오기 완료')
            elapsed = time.time() - started
            restored = frb.evaluate('PortalWorkspaceAdapter.capture()' if app == 'projects' else 'captureWorkspace()')
            if app == 'projects': assert pm_semantic(restored) == pm_semantic(source), 'PM files differ after restore'
            else: assert bi_semantic(restored) == bi_semantic(source), (bi_semantic(restored), bi_semantic(source))
            pb.reload(); fb.locator('#portal-app-tools').wait_for(); frb = pb.frames[1]
            if app == 'insight': frb.wait_for_function('()=>storageState.ready')
            else: frb.wait_for_function('()=>window.PortalProjectReady'); frb.evaluate('window.PortalProjectReady')
            again = frb.evaluate('PortalWorkspaceAdapter.capture()' if app == 'projects' else 'captureWorkspace()')
            assert (pm_semantic(again) == pm_semantic(source)) if app == 'projects' else (bi_semantic(again) == bi_semantic(source)), 'restored work must survive reload'
            if app == 'projects': fb.locator('#portal-app-tools').wait_for(); expect(fb.get_by_text('복구 대상 프로젝트').first).to_be_visible()
            assert not errors_b, errors_b; cb.close()
            print(f'PASS {app} recovery file restored into a fresh profile in {elapsed:.1f}s; semantic equal after reload; other-app/tampered files rejected without changing work', flush=True)
        b.close()


if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1', 0), StudioHandler); Thread(target=server.serve_forever, daemon=True).start()
    try: run('http://127.0.0.1:' + str(server.server_port))
    finally: server.shutdown()
