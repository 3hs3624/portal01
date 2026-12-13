"""E02 prototype: a Write Studio recovery file made in one browser profile restores into a fresh profile.

Bad files (tampered, newer version, other app, other account, broken JSON) are rejected before the current work changes.
"""
from threading import Thread
from http.server import ThreadingHTTPServer
from pathlib import Path
import json, sys, time
from playwright.sync_api import sync_playwright, expect
from write_studio_blocks import StudioHandler, chromium_executable

USER = 'recovery-fixture-user'
NOW = '2026-12-01T09:00:00.000Z'


def fixture():
    folders = [{'id': 'fx-folder-report', 'name': '보고서'}, {'id': 'fx-folder-weekly', 'name': '주간', 'parentId': 'fx-folder-report'}]
    docs = [
        {'id': 'fx-doc-plan', 'title': '복구 계획', 'content': '# 복구 계획\n\n- [ ] 새 PC에서 복원\n\n| 항목 | 값 |\n| --- | --- |\n| RTO | 5분 |\n', 'folderId': 'fx-folder-report', 'createdAt': '2026-11-01T00:00:00.000Z', 'updatedAt': NOW},
        {'id': 'fx-doc-weekly', 'title': '주간 보고 49주', 'content': '## 진행\n\n한글 본문과 **강조**', 'folderId': 'fx-folder-weekly', 'createdAt': '2026-11-02T00:00:00.000Z', 'updatedAt': NOW},
        {'id': 'fx-doc-root', 'title': '폴더 밖 메모', 'content': '메모', 'folderId': '', 'createdAt': '2026-11-03T00:00:00.000Z', 'updatedAt': NOW},
    ]
    return {'format': 'md-editor-workspace', 'version': 1, 'documents': docs, 'folders': folders, 'activeId': 'fx-doc-plan', 'theme': 'light'}


def semantic(w):
    keys = ['id', 'title', 'content', 'folderId', 'createdAt', 'updatedAt', 'tags']
    return {'documents': sorted(({k: d.get(k) for k in keys} for d in w['documents']), key=lambda d: d['id']),
            'folders': sorted(({k: f.get(k) for k in ['id', 'name', 'parentId']} for f in w['folders']), key=lambda f: f['id'])}


def open_app(browser, base, user, route):
    c = browser.new_context(viewport={'width': 1400, 'height': 1000}, accept_downloads=True)
    c.route('**/' + route, lambda r: r.fulfill(content_type='text/html', body='<script>window.__portalAuthenticated=true;window.PortalUserId=' + json.dumps(user) + '</script><iframe src="/portal01/apps/markdown/" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>'))
    page = c.new_page(); errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(base + '/' + route); f = page.frame_locator('iframe'); f.locator('.block-editor-content').wait_for()
    fr = page.frames[1]; fr.wait_for_function('()=>!APP.loading')
    return c, page, f, fr, errors


def run(base):
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=chromium_executable(), args=['--no-sandbox', '--disable-dev-shm-usage'])
        # Profile A: load the fixture through the existing JSON import, then make an external recovery file.
        ca, pa, fa, fra, errors_a = open_app(b, base, USER, 'recovery-a')
        dialog = fa.locator('.studio-storage-dialog'); status = dialog.locator('.portal-cloud-status')
        fa.locator('#portal-cloud-open').click(); expect(dialog).to_be_visible()
        dialog.get_by_role('button', name='백업·복구 목록', exact=True).click()
        recovery = dialog.locator('.studio-storage-recovery'); expect(recovery).to_contain_text('아직 만들지 않음'); expect(recovery).to_contain_text('기록 없음')
        with pa.expect_file_chooser() as chooser: dialog.get_by_role('button', name='백업 JSON 가져오기', exact=True).click()
        chooser.value.set_files({'name': 'fixture.json', 'mimeType': 'application/json', 'buffer': json.dumps(fixture(), ensure_ascii=False).encode()})
        dialog.locator('[data-storage-action=apply]').click(); expect(status).to_contain_text('불러오기 완료')
        source = fra.evaluate('captureWorkspace()'); assert semantic(source) == semantic(fixture()), semantic(source)
        dialog.get_by_role('button', name='백업·복구 목록', exact=True).click()
        with pa.expect_download() as event: dialog.get_by_role('button', name='복구본 파일 만들기', exact=True).click()
        path = Path('work/recovery-package.json').resolve(); event.value.save_as(path); text = path.read_text(); pkg = json.loads(text)
        assert event.value.suggested_filename.startswith('write-studio-recovery-') and event.value.suggested_filename.endswith('.json')
        assert pkg['format'] == 'portal-recovery-package' and pkg['version'] == 1 and pkg['app'] == 'markdown' and pkg['checksum'].startswith('sha256:')
        assert USER not in text, 'raw account id must not be written to the file'
        assert pkg['summary']['count'] == 3 and pkg['summary']['folders'] == 2
        expect(status).to_contain_text('복구본 파일을 만들었습니다'); expect(recovery).to_contain_text('문서 3개')
        assert not errors_a, errors_a
        ca.close()

        # Profile B: brand-new browser context (empty IndexedDB/localStorage), same account.
        cb, pb, fb, frb, errors_b = open_app(b, base, USER, 'recovery-b')
        dialog = fb.locator('.studio-storage-dialog'); status = dialog.locator('.portal-cloud-status'); recovery = dialog.locator('.studio-storage-recovery')
        starter = frb.evaluate('captureWorkspace()'); assert {d['id'] for d in starter['documents']}.isdisjoint({d['id'] for d in fixture()['documents']})
        fb.locator('#portal-cloud-open').click(); expect(dialog).to_be_visible(); dialog.get_by_role('button', name='백업·복구 목록', exact=True).click()
        expect(recovery).to_contain_text('아직 만들지 않음')

        def edited(fn):
            x = json.loads(text); fn(x); return json.dumps(x, ensure_ascii=False)
        other_account = frb.evaluate('async t=>JSON.stringify(await PortalRecoveryPackage.build(JSON.parse(t).workspace,{app:"markdown",workspaceFormat:"md-editor-workspace",userId:"someone-else"}))', text)
        bad = [
            ('tampered.json', edited(lambda x: x['workspace']['documents'][0].update(content='변조된 본문')), '무결성 불일치'),
            ('newer.json', edited(lambda x: x.update(version=2)), '더 새로운 버전'),
            ('insight.json', edited(lambda x: x.update(app='insight')), '다른 앱'),
            ('other-account.json', other_account, '다른 계정'),
            ('broken.json', text[: len(text) // 2], '손상'),
        ]
        for label, button in [('복구본에서 복원', '복구본에서 복원'), ('기존 JSON 가져오기', '백업 JSON 가져오기')]:
            for name, body, message in bad:
                if button == '백업 JSON 가져오기' and name == 'broken.json':
                    message = '손상'
                with pb.expect_file_chooser() as chooser: dialog.get_by_role('button', name=button, exact=True).click()
                chooser.value.set_files({'name': name, 'mimeType': 'application/json', 'buffer': body.encode()})
                expect(status).to_contain_text(message); expect(status).to_have_class('portal-cloud-status cloud-error')
                expect(dialog.locator('[data-storage-action=apply]')).to_have_count(0)
                assert semantic(frb.evaluate('captureWorkspace()')) == semantic(starter), label + ' ' + name + ' changed current work'
                if button == '복구본에서 복원': expect(recovery).to_contain_text('실패'); expect(recovery).to_contain_text(name)

        # Check-only verification records a passing restore test without touching the current work.
        with pb.expect_file_chooser() as chooser: dialog.get_by_role('button', name='복구본 검사 (적용 안 함)', exact=True).click()
        chooser.value.set_files(str(path)); expect(status).to_contain_text('복구본 검사 통과')
        expect(recovery).to_contain_text('통과'); expect(recovery).to_contain_text('계정 일치')
        assert semantic(frb.evaluate('captureWorkspace()')) == semantic(starter)

        # Restore: verify → review → apply (current work is backed up first).
        started = time.monotonic()
        with pb.expect_file_chooser() as chooser: dialog.get_by_role('button', name='복구본에서 복원', exact=True).click()
        chooser.value.set_files(str(path)); expect(dialog.locator('[data-storage-action=apply]')).to_be_visible()
        dialog.locator('[data-storage-action=apply]').click(); expect(status).to_contain_text('불러오기 완료')
        seconds = time.monotonic() - started
        restored = frb.evaluate('captureWorkspace()'); assert semantic(restored) == semantic(source), (semantic(restored), semantic(source))
        records = frb.evaluate("()=>new Promise((resolve,reject)=>{const r=indexedDB.open('studio-storage-backups',1);r.onsuccess=()=>{const q=r.result.transaction('snapshots').objectStore('snapshots').getAll();q.onsuccess=()=>resolve(q.result);q.onerror=reject;};r.onerror=reject})")
        assert any(semantic(x['workspace']) == semantic(starter) for x in records), 'previous work must be backed up before restore'
        assert any(x['reason'].startswith('외부 복구본') for x in records)
        assert seconds < 300, seconds
        dialog.get_by_role('button', name='백업·복구 목록', exact=True).click(); pb.screenshot(path=str(Path('work/recovery-restore.png').resolve()))
        dialog.get_by_role('button', name='저장소 닫기', exact=True).click()

        # The restored work survives a reload of the new profile.
        frb.wait_for_function('()=>!ST.dirty&&!ST.saving'); pb.reload(); fb.locator('.block-editor-content').wait_for(); frb = pb.frames[1]; frb.wait_for_function('()=>!APP.loading')
        assert semantic(frb.evaluate('captureWorkspace()')) == semantic(source)
        assert not errors_b, errors_b
        cb.close(); b.close()
        print('PASS recovery file from profile A restored into fresh profile B in %.1fs; IDs/documents/folders equal; tampered/newer/other-app/other-account/broken files rejected without changing work' % seconds)


if __name__ == '__main__':
    Path('work').mkdir(exist_ok=True)
    s = ThreadingHTTPServer(('127.0.0.1', 0), StudioHandler); Thread(target=s.serve_forever, daemon=True).start()
    try: run('http://127.0.0.1:' + str(s.server_port))
    finally: s.shutdown()
