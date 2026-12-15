# E02 백업·복구 독립 검증 기록 (2026-12-15)

대상: [E02 완성 실행 기록](2026-12-15-e02-complete.md)과 PR #12(병합 `862ddfb`), 검증 시작 시점 main·gh-pages `028d89a`.
목적: 완료 보고의 항목을 다시 실행해 확인하고, 미검증으로 남긴 두 항목(설치형 폴더 자동 백업, 대용량 복구 시간)을 가능한 범위에서 측정한다.

## 환경

Linux 컨테이너(4코어), Python 3.13, Playwright 1.62.0(`ci/requirements.txt`), Chromium 1243(`CHROMIUM_BIN`), Node 22, Electron 43(`desktop/package-lock.json`), xvfb. 설치형 폴더 대화상자 조작에는 시험용으로 xdotool을 설치해 사용했다(저장소 도구 아님).

## 항목별 결과

| 항목 | 결과 | 근거 |
|---|---|---|
| 회귀 6묶음 | 통과 | `python scripts/regression.py --suite <6묶음>` 38건 모두 통과(028d89a). |
| 원격 CI·배포 | 통과 | main·gh-pages `028d89a`의 Quality gate(회귀 6묶음·release-ready·deploy), Design documentation, Restore verified web release(validate) 성공. github.io 직접 접속은 이 환경 네트워크에서 막혀 미확인. |
| PM·BI 복구본 | 통과 | `tests/pm_bi_recovery.py`: PM 프로젝트·이력·Excel 첨부, BI 대시보드·연결 데이터 동일, 변조·다른 앱 거부. |
| 외부 자동 백업 기본 꺼짐(브라우저) | 통과 | `tests/recovery_auto_backup.py`, `node tests/recovery_package.cjs`. |
| 설치형 새 profile 복원 | 통과 | 로컬 `npm run recovery`(WS 565ms·BI 535ms), 4 OS CI run 49444326981 로그: Windows 569/540ms, macOS ARM 849/825ms, macOS Intel 724/601ms, Ubuntu 543/535ms. |
| 설치형 폴더 자동 백업 | **결함 → 수정** | 아래 절. |
| 대용량 복구 시간 | 측정(브라우저) | 아래 절. 목표 5분 이내를 60MB까지 충족. |

## 설치형 폴더 자동 백업 실측

시험용 Electron 진입점이 `desktop/src/main.cjs`를 그대로 불러오고, 새 profile에서 Write Studio 백업·복구 목록을 열어 `백업 폴더 선택`을 눌렀다. GTK 폴더 대화상자(`Select where this site can save changes`)를 xdotool로 조작해 폴더를 골랐다.

- 기존 정책(권한 요청 모두 거부): `fileSystem` 권한 요청(`writable`, 디렉터리)이 거부되어 폴더가 저장되지 않았다. 화면에는 `폴더 선택을 취소했습니다.`가 표시됐다. 사용자는 취소하지 않았으므로 사실과 다른 안내이고, 영역은 `백업 폴더 선택`·`자동 백업 켜기` 버튼을 사용 가능한 것처럼 보여 주었다. 이어서 켜기를 누르면 `자동 백업 폴더를 먼저 선택해 주세요.`만 반복된다.
- 비교 실행(시험 진입점에서만 권한 허용): 폴더 선택 → 켜기 → `portal-markdown-<계정12자>-auto-recovery-*.json` 쓰기·다시 읽기 검사가 동작했다. 기능 코드 자체는 설치형에서도 동작하며, 막는 것은 설치형 권한 정책이다.

수정: 설치형 README의 원칙(네이티브 파일 쓰기 기능을 새로 열지 않음)에 따라 권한 정책은 바꾸지 않았다. `storage-flow.js`에서 `portal01:` 출처를 설치형으로 판단해 외부 자동 백업 영역을 미지원(`data-recovery-auto=unsupported`)으로 표시하고 폴더 선택·켜기 버튼을 두지 않는다. 안내 문구: `설치형 미리보기는 보안 정책으로 폴더 쓰기 권한을 막아 폴더 자동 백업을 지원하지 않습니다. 위 ‘복구본 파일 만들기’로 직접 보관해 주세요.` `desktop/scripts/recovery-smoke.cjs` restore 단계가 WS·BI에서 이 표시를 확인하며, 4 OS Desktop preview에서 실행된다. 브라우저 동작은 바뀌지 않았다.

관찰(범위 밖, 미검증): 같은 권한 정책 때문에 저장소의 로컬·OneDrive·Google Drive 폴더 연결도 설치형에서는 거부될 것으로 보인다. 설치형 HostBridge 단계(E04/E08)에서 다룬다.

## 대용량 복구 시간 측정 (브라우저, Write Studio)

시험용 스크립트로 400문서(앱 한도 500문서 이내) 작업공간을 크기별로 만들고, 새 browser context에서 실제 `복구본에서 복원` 입력으로 파일 선택 → 검사 통과 → 적용 완료까지 측정했다. headless Chromium, 4코어 컨테이너 기준이며 사용자 PC 성능과 다를 수 있다.

| 작업공간 | 복구본 파일 | 만들기 | 검사 | 적용 | 선택→적용 합계 |
|---|---|---|---|---|---|
| 1MB(43문서) | 1.1MB | 16ms | 59ms | 185ms | 0.2초 |
| 10MB | 10.5MB | 187ms | 357ms | 1,137ms | 1.5초 |
| 30MB | 31.4MB | 505ms | 884ms | 2,210ms | 3.1초 |
| 45MB | 47.3MB | 792ms | 1,389ms | 3,599ms | 5.0초 |
| 60MB | 62.7MB | 1,135ms | 1,824ms | 4,939ms | 6.8초 |

- 크기에 거의 비례하며 60MB에서도 목표(5분)보다 충분히 짧다.
- 501문서 이상 작업공간은 Write Studio 형식 검사(`문서 수 1~500개`)로 복원이 거부된다. 앱이 500문서를 넘게 만들지 않으므로 정상 사용에서는 생기지 않는다.
- 미측정: PM·BI 대용량, 설치형 대용량, 실제 동기화 폴더(OneDrive·Google Drive)에서 파일을 읽는 시간.

## 검증

- 수정 후 로컬: `npm run stage && PORTAL01_NO_SANDBOX=1 xvfb-run -a npm run recovery` 통과(미지원 표시 확인 포함), unit 묶음, `design_inventory --check`, `spec_catalog --check`, `sync_manual --check` 통과. 4 OS·원격 회귀 결과는 PR CI에서 확인한다.
