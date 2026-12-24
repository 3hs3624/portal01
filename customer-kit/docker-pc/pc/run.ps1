# install.cmd와 backup.cmd가 부르는 스크립트. 다시 실행해도 기존 자료와 비밀값을 바꾸지 않습니다.
param([string]$Action = 'install', [string]$Email = '')
$OutputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Set-Location (Split-Path $PSScriptRoot -Parent)
$site = '{{SITE_URL}}'; $mailbox = 'http://localhost:{{MAIL_PORT}}'
function Fail($text) { Write-Host "`n실패: $text" -ForegroundColor Red; exit 1 }
function Step($text) { Write-Host "`n== $text" -ForegroundColor Cyan }

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Fail 'Docker Desktop을 찾지 못했습니다. 설치한 뒤 다시 실행하세요.' }
$os = docker info --format '{{.OSType}}'
if ($LASTEXITCODE) { Fail 'Docker가 실행 중이 아닙니다. Docker Desktop을 열고 Engine running 표시가 나오면 다시 실행하세요.' }
if ($os -ne 'linux') { Fail 'Docker Desktop이 Windows 컨테이너 모드입니다. 작업 표시줄의 Docker 아이콘 메뉴에서 Switch to Linux containers를 고르세요.' }

if ($Action -eq 'backup') {
  docker compose run --rm -T tools backup --out /backup
  if ($LASTEXITCODE) { Fail '백업하지 못했습니다. 위 메시지를 확인하세요.' }
  Write-Host "`n백업 위치: $(Join-Path (Get-Location) 'db\backup')"; exit 0
}

if (-not (Test-Path 'ap/.env') -or -not (Test-Path 'db/.env')) {
  Step '1/4 비밀번호와 접속 키 만들기 (처음에는 이미지를 받느라 몇 분 걸립니다)'
  docker run --rm -v "${PWD}:/kit" -w /kit postgres:17-bookworm sh setup.sh --pc
  if ($LASTEXITCODE) { Fail '비밀값을 만들지 못했습니다. 이 폴더를 Docker가 쓸 수 있는지 확인하세요.' }
}
Step '2/4 AP와 DB 시작'
docker compose up -d --wait
if ($LASTEXITCODE) { docker compose ps -a; Fail "컨테이너가 시작되지 않았습니다. 위 메시지를 확인하세요. 포트 오류라면 {{SITE_PORT}}, {{MAIL_PORT}}, 15432를 다른 프로그램이 쓰는지 확인하세요." }
Step '3/4 설치 도구 준비'
docker compose --profile tools build --quiet installer
if ($LASTEXITCODE) { Fail '설치 도구를 만들지 못했습니다.' }
$state = docker compose run --rm -T installer status
if ($LASTEXITCODE) { Fail 'DB에 접속하지 못했습니다.' }
if ("$state".Trim() -ne 'ready') {
  while ($Email -notmatch '^[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$') { $Email = (Read-Host '관리자로 쓸 이메일').Trim() }
}
Step '4/4 데이터베이스 설치와 확인'
docker compose run --rm -T installer install $Email
if ($LASTEXITCODE) { Fail '설치하지 못했습니다. 위 메시지를 확인하세요.' }
Write-Host "`n설치가 끝났습니다." -ForegroundColor Green
Write-Host "포털:   $site"
Write-Host "메일함: $mailbox  (로그인 인증코드가 여기로 옵니다)"
if ($env:OS -eq 'Windows_NT') { Start-Process $mailbox; Start-Process $site }
