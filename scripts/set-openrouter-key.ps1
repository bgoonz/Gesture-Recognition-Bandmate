# Prompts for an OpenRouter API key (input is hidden) and saves it as OPENROUTER_API_KEY in the
# git-ignored .env file at the project root. Other lines in .env are kept. Run it from anywhere:
#   .\scripts\set-openrouter-key.ps1
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root '.env'

# Never write the key to a file git could commit.
git -C $root check-ignore --quiet .env
if ($LASTEXITCODE -ne 0) { throw '.env is not ignored by git. Add ".env" to .gitignore first. Nothing was saved.' }

$secure = Read-Host 'Paste your OpenRouter API key, then press Enter (it stays hidden)' -AsSecureString
$key = [System.Net.NetworkCredential]::new('', $secure).Password.Trim()
if (-not $key) { throw 'No key entered. Nothing was saved.' }
if ($key -match '\s') { throw 'That has spaces or line breaks in it, so it is not a key. Nothing was saved.' }
if (-not $key.StartsWith('sk-or-')) { Write-Warning 'OpenRouter keys normally start with "sk-or-". Saving it anyway; run this again if it was the wrong text.' }

$lines = @()
if (Test-Path -LiteralPath $envFile) {
  $lines = @([System.IO.File]::ReadAllLines($envFile) | Where-Object { $_ -notmatch '^\s*OPENROUTER_API_KEY\s*=' })
}
$lines += "OPENROUTER_API_KEY=$key"
# UTF-8 without a BOM, which Windows PowerShell's Set-Content would add.
[System.IO.File]::WriteAllLines($envFile, [string[]]$lines, [System.Text.UTF8Encoding]::new($false))

Write-Host "Saved OPENROUTER_API_KEY to $envFile" -ForegroundColor Green
