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

$secrets = 'ap/.env', 'ap/db-ca.crt', 'db/.env', 'db/tls'
if (-not (Test-Path 'ap/.env') -and -not (Test-Path 'db/.env')) {
  # 다른 폴더에서 설치한 포털이 있으면 그 비밀값을 가져옵니다. 새로 만들면 기존 자료에 접속할 수 없습니다.
  $project = if ($env:COMPOSE_PROJECT_NAME) { $env:COMPOSE_PROJECT_NAME } else { 'portal' }
  $id = docker ps -aq --filter "label=com.docker.compose.project=$project" --filter 'label=com.docker.compose.service=db' | Select-Object -First 1
  if ($id) {
    $labels = docker inspect --format '{{json .Config.Labels}}' $id | ConvertFrom-Json
    $old = $labels.'com.docker.compose.project.working_dir'
    if ($old -and -not ($secrets | Where-Object { -not (Test-Path -LiteralPath (Join-Path $old $_)) })) {
      Step "기존 설치를 이어받기: $old"
      foreach ($item in $secrets) { Copy-Item -LiteralPath (Join-Path $old $item) -Destination $item -Recurse -ErrorAction Stop }
    }
  }
  if (-not (Test-Path 'db/.env') -and (docker volume ls -q) -contains "${project}_data") { Fail '이 PC에 포털 자료가 있지만 이전 설치 폴더를 찾지 못했습니다. 이 압축을 이전 설치 폴더에 덮어 푼 뒤 그 폴더의 install.cmd를 실행하세요. 자료는 바뀌지 않았습니다.' }
}
if (-not (Test-Path 'ap/.env') -or -not (Test-Path 'db/.env')) {
  Step '1/4 비밀번호와 접속 키 만들기 (처음에는 이미지를 받느라 몇 분 걸립니다)'
  docker run --rm -v "${PWD}:/kit" -w /kit postgres:17-bookworm sh setup.sh --pc
  if ($LASTEXITCODE) { Fail '비밀값을 만들지 못했습니다. 이 폴더를 Docker가 쓸 수 있는지 확인하세요.' }
}
Step '2/4 AP와 DB 시작'
# 덮어 푼 새 파일이 실행 중인 컨테이너에도 반영되도록 다시 만듭니다. 자료는 Docker 볼륨에 남습니다.
docker compose up -d --wait --force-recreate
if ($LASTEXITCODE) { docker compose ps -a; Fail "컨테이너가 시작되지 않았습니다. 위 메시지를 확인하세요. 포트 오류라면 {{SITE_PORT}}, {{MAIL_PORT}}, 15432를 다른 프로그램이 쓰는지 확인하세요." }
Step '3/4 설치 도구 준비'
docker compose --profile tools build --quiet installer
if ($LASTEXITCODE) { Fail '설치 도구를 만들지 못했습니다.' }
$state = docker compose run --rm -T installer status | ForEach-Object { $_.Trim() }
if ($LASTEXITCODE) { Fail 'DB에 접속하지 못했습니다.' }
if ($state -contains 'update') {
  Step '기존 자료 백업 (새 기능을 추가하기 전)'
  docker compose run --rm -T tools backup --out /backup
  if ($LASTEXITCODE) { Fail '백업하지 못해 업데이트를 멈췄습니다. 데이터베이스는 바뀌지 않았습니다.' }
  Write-Host "백업 위치: $(Join-Path (Get-Location) 'db\backup')"
}
if ($state -contains 'new') {
  while ($Email -notmatch '^[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$') { $Email = (Read-Host '관리자로 쓸 이메일').Trim() }
}
Step '4/4 데이터베이스 설치·업데이트와 확인'
docker compose run --rm -T installer install $Email
if ($LASTEXITCODE) { Fail '설치하지 못했습니다. 위 메시지를 확인하세요.' }
Write-Host "`n설치가 끝났습니다." -ForegroundColor Green
Write-Host "포털:   $site"
Write-Host "메일함: $mailbox  (로그인 인증코드가 여기로 옵니다)"
if ($env:OS -eq 'Windows_NT') { Start-Process $mailbox; Start-Process $site }
