"""E02 external automatic backup: off by default, user-chosen folder/interval/keep count, verified writes, own-file pruning and visible failure.

The folder picker is replaced by an origin-private directory so headless Chromium can exercise the real File System Access write path.
"""
from threading import Thread
from http.server import ThreadingHTTPServer
import json
from playwright.sync_api import sync_playwright, expect
from write_studio_blocks import StudioHandler, chromium_executable

USER = 'recovery-auto-user'
PICKER = '''()=>{window.showDirectoryPicker=async()=>{const root=await navigator.storage.getDirectory();return root.getDirectoryHandle('picked-backups',{create:true});};}'''
LIST = '''async()=>{const root=await navigator.storage.getDirectory(),d=await root.getDirectoryHandle('picked-backups',{create:true}),out=[];for await(const [n,h] of d.entries())if(h.kind==='file')out.push(n);return out.sort();}'''


def run(base):
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=chromium_executable(), args=['--no-sandbox', '--disable-dev-shm-usage'])
        c = b.new_context(viewport={'width': 1400, 'height': 1000})
        c.route('**/auto-host', lambda r: r.fulfill(content_type='text/html', body='<script>window.__portalAuthenticated=true;window.PortalUserId=' + json.dumps(USER) + '</script><iframe src="/portal01/apps/markdown/" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>'))
        page = c.new_page(); errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(base + '/auto-host'); f = page.frame_locator('iframe'); f.locator('.block-editor-content').wait_for()
        fr = page.frames[1]; fr.wait_for_function('()=>!APP.loading'); fr.evaluate(PICKER)
        # A file the user keeps in the same folder must never be pruned.
        fr.evaluate('''async()=>{const root=await navigator.storage.getDirectory(),d=await root.getDirectoryHandle('picked-backups',{create:true});for(const n of ['my-notes.txt','portal-markdown-0123456789ab-auto-recovery-20200101-000000Z.json']){const h=await d.getFileHandle(n,{create:true}),w=await h.createWritable();await w.write('keep');await w.close();}}''')
        dialog = f.locator('.studio-storage-dialog'); status = dialog.locator('.portal-cloud-status')
        f.locator('#portal-cloud-open').click(); expect(dialog).to_be_visible()
        dialog.get_by_role('button', name='백업·복구 목록', exact=True).click()
        auto = dialog.locator('.studio-storage-recovery-auto')
        expect(auto).to_have_attribute('data-recovery-auto', 'off'); expect(auto).to_contain_text('꺼짐'); expect(auto).to_contain_text('선택 안 함')
        # Default off: a scheduled tick writes nothing.
        fr.evaluate('PortalWriteStorageUI.recoveryAuto()'); assert fr.evaluate(LIST) == ['my-notes.txt', 'portal-markdown-0123456789ab-auto-recovery-20200101-000000Z.json']
        dialog.get_by_role('button', name='자동 백업 켜기', exact=True).click(); expect(status).to_contain_text('폴더를 먼저 선택')
        dialog.get_by_role('button', name='백업 폴더 선택', exact=True).click(); expect(status).to_contain_text('picked-backups')
        dialog.get_by_label('자동 백업 보관 수', exact=True).select_option('3'); expect(status).to_contain_text('최근 3개')
        dialog.get_by_role('button', name='자동 백업 켜기', exact=True).click(); expect(status).to_contain_text('자동 백업을 켰습니다')
        expect(auto).to_have_attribute('data-recovery-auto', 'on'); expect(auto).to_contain_text('쓰기 후 검사 통과'); expect(auto).to_contain_text('매일 · 최근 3개 보관')
        files = fr.evaluate(LIST); own = [n for n in files if n.startswith('portal-markdown-') and '-auto-recovery-' in n and '0123456789ab' not in n]
        assert len(own) == 1 and 'my-notes.txt' in files, files
        pkg = json.loads(fr.evaluate('''async n=>{const root=await navigator.storage.getDirectory(),d=await root.getDirectoryHandle('picked-backups');return (await (await d.getFileHandle(n)).getFile()).text();}''', own[0]))
        assert pkg['format'] == 'portal-recovery-package' and pkg['app'] == 'markdown' and USER not in json.dumps(pkg)
        print('PASS automatic backup is off by default, needs a chosen folder, writes and verifies the first file when enabled', flush=True)

        # Not due yet: a tick does not write again.
        fr.evaluate('PortalWriteStorageUI.recoveryAuto()'); assert len([n for n in fr.evaluate(LIST) if 'auto-recovery' in n and '0123456789ab' not in n]) == 1
        # Due (last success moved back a day) and unchanged: keeps the verified file instead of writing a copy.
        age = '''async()=>{const tag=await PortalRecoveryPackage.accountTag(window.PortalUserId),k='portal-recovery-status-markdown-'+tag.slice(0,16),s=JSON.parse(localStorage.getItem(k));s.auto.at=new Date(Date.now()-90000000).toISOString();localStorage.setItem(k,JSON.stringify(s));}'''
        fr.evaluate(age); fr.evaluate('PortalWriteStorageUI.recoveryAuto()')
        assert len([n for n in fr.evaluate(LIST) if 'auto-recovery' in n and '0123456789ab' not in n]) == 1
        # Manual runs after edits write new files; beyond keep=3 only this policy's oldest files are removed.
        for i in range(4):
            fr.evaluate('''n=>{APP.documents[0].content+='\\n자동 백업 '+n;APP.documents[0].updatedAt=new Date().toISOString();}''', i)
            fr.wait_for_timeout(1100)
            prev = status.text_content(); dialog.get_by_role('button', name='지금 자동 백업 실행', exact=True).click(); expect(status).not_to_have_text(prev); expect(status).to_contain_text('자동 백업 완료')
        files = fr.evaluate(LIST); own = [n for n in files if 'auto-recovery' in n and '0123456789ab' not in n]
        assert len(own) == 3 and 'my-notes.txt' in files and 'portal-markdown-0123456789ab-auto-recovery-20200101-000000Z.json' in files, files
        expect(status).to_contain_text('정리')
        print('PASS not-due and unchanged ticks keep the last verified file; keep count prunes only this account\'s own files, not another account\'s in the same folder', flush=True)

        # Permission lost: the scheduled run fails visibly and does not write.
        fr.evaluate(age)
        fr.evaluate('''()=>{const real=FileSystemDirectoryHandle.prototype.queryPermission;FileSystemDirectoryHandle.prototype.queryPermission=async function(){return 'prompt'};FileSystemDirectoryHandle.prototype.requestPermission=async function(){return 'denied'};}''')
        dialog.get_by_role('button', name='← 저장소 화면으로 돌아가기').click(); dialog.get_by_role('button', name='저장소 닫기').click()
        fr.evaluate('PortalWriteStorageUI.recoveryAuto()')
        expect(f.locator('#portal-cloud-open')).to_have_class(__import__('re').compile('recovery-warning'))
        assert len([n for n in fr.evaluate(LIST) if 'auto-recovery' in n and '0123456789ab' not in n]) == 3
        f.locator('#portal-cloud-open').click(); dialog.get_by_role('button', name='백업·복구 목록', exact=True).click()
        expect(auto).to_have_attribute('data-recovery-auto', 'failed'); expect(auto).to_contain_text('폴더 접근 승인 필요')
        dialog.get_by_role('button', name='폴더 접근 허용 후 지금 백업', exact=True).click(); expect(status).to_contain_text('승인')
        dialog.get_by_role('button', name='자동 백업 끄기', exact=True).click(); expect(status).to_contain_text('자동 백업을 껐습니다')
        expect(auto).to_have_attribute('data-recovery-auto', 'off')
        assert 'recovery-warning' not in (f.locator('#portal-cloud-open').get_attribute('class') or '')
        print('PASS lost folder permission is shown as a failure without writing; turning off clears the warning and keeps files', flush=True)
        assert not errors, errors
        b.close()


if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1', 0), StudioHandler); Thread(target=server.serve_forever, daemon=True).start()
    try: run('http://127.0.0.1:' + str(server.server_port))
    finally: server.shutdown()
