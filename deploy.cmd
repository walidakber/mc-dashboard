@echo off
rem mcdash one-command deploy wrapper for Windows (bypasses ExecutionPolicy)
rem Usage: deploy.cmd -ServerIp 123.45.67.89 [-Bedrock] [-NoPlugins] [-KeyPath path\to\key]
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy.ps1" %*
