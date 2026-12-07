@echo off
title Smart-Blood - Cloudflare Tunnel
powershell -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-cloudflare-tunnel.ps1"
pause
