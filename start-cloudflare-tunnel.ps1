$ErrorActionPreference = 'Continue'
$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$tunnelFile = Join-Path $projectRoot '.tunnel-url'

$cloudflared = (Get-Command cloudflared -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -First 1)
if (-not $cloudflared -and (Test-Path 'C:\Program Files (x86)\cloudflared\cloudflared.exe')) {
    $cloudflared = 'C:\Program Files (x86)\cloudflared\cloudflared.exe'
}
if (-not $cloudflared -and (Test-Path 'C:\Program Files\cloudflared\cloudflared.exe')) {
    $cloudflared = 'C:\Program Files\cloudflared\cloudflared.exe'
}

if (-not $cloudflared) {
    Write-Host '[LOI] Khong tim thay cloudflared.exe. Hay cai dat bang: winget install Cloudflare.cloudflared' -ForegroundColor Red
    exit 1
}

Write-Host '============================================================' -ForegroundColor Cyan
Write-Host '  Smart-Blood - Cloudflare Quick Tunnel (http://localhost:5173)' -ForegroundColor Cyan
Write-Host '  Tu dong dong bo link public vao file .tunnel-url cho ma QR' -ForegroundColor Cyan
Write-Host '  Nhan Ctrl+C de dung tunnel.' -ForegroundColor DarkGray
Write-Host '============================================================' -ForegroundColor Cyan
Write-Host ''

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

& $cloudflared tunnel --url http://localhost:5173 --protocol http2 2>&1 | ForEach-Object {
    $line = $_.ToString()
    Write-Host $line
    if ($line -match 'https://[a-z0-9-]+\.trycloudflare\.com') {
        $url = $Matches[0]
        [System.IO.File]::WriteAllText($tunnelFile, "$url`n", $utf8NoBom)
        Write-Host ''
        Write-Host '============================================================' -ForegroundColor Green
        Write-Host "  DA CAP NHAT .tunnel-url => $url" -ForegroundColor Green
        Write-Host '  Hay nhan F5 tai http://localhost:5173/ de quet ma QR moi!' -ForegroundColor Green
        Write-Host '============================================================' -ForegroundColor Green
        Write-Host ''
    }
}
