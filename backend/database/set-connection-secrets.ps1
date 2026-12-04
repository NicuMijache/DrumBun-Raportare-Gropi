# Pune șirurile de conexiune ale aplicației în user-secrets (pasul 2).
# User-secrets = un fișier secrets.json din profilul tău Windows (%APPDATA%\Microsoft\UserSecrets),
# în afara proiectului, deci parola nu ajunge niciodată în Git. ASP.NET Core îl citește în Development.
#
# Rulare (din folderul backend):
#   powershell -ExecutionPolicy Bypass -File database/set-connection-secrets.ps1
param(
    [string]$Project = (Join-Path $PSScriptRoot '..\DrumBun.Api\DrumBun.Api.csproj')
)
$ErrorActionPreference = 'Stop'

# Fișierul de secrete al proiectului e ales după UserSecretsId din .csproj.
$secretsId = ([xml](Get-Content $Project)).Project.PropertyGroup.UserSecretsId | Where-Object { $_ } | Select-Object -First 1
if (-not $secretsId) { throw "Proiectul $Project nu are UserSecretsId." }
$secretsDir  = Join-Path $env:APPDATA "Microsoft\UserSecrets\$secretsId"
$secretsFile = Join-Path $secretsDir 'secrets.json'

# Parola se tastează ascuns și nu se afișează nicăieri.
$secure   = Read-Host 'Parola utilizatorului drumbun (nu se afiseaza)' -AsSecureString
$password = (New-Object System.Net.NetworkCredential('', $secure)).Password
if (-not $password) { throw 'Parola nu poate fi goala.' }

function New-ConnectionString([string]$database) {
    # DbConnectionStringBuilder pune ghilimele corect dacă parola conține ; " sau spații.
    $b = New-Object System.Data.Common.DbConnectionStringBuilder
    $b['Host'] = 'localhost'
    $b['Port'] = '5432'
    $b['Database'] = $database
    $b['Username'] = 'drumbun'
    $b['Password'] = $password
    $b.ConnectionString
}

# Păstrăm celelalte secrete (ex. cheile Google de mai târziu); schimbăm doar cele două chei.
$secrets = @{}
if (Test-Path $secretsFile) {
    $existing = Get-Content $secretsFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($existing) { $existing.PSObject.Properties | ForEach-Object { $secrets[$_.Name] = $_.Value } }
}
$secrets['ConnectionStrings:DrumBun']     = New-ConnectionString 'drumbun'
$secrets['ConnectionStrings:DrumBunTest'] = New-ConnectionString 'drumbun_test'

New-Item -ItemType Directory -Force $secretsDir | Out-Null
# UTF-8 fără BOM, cum îl scrie și „dotnet user-secrets”.
[IO.File]::WriteAllText($secretsFile, ($secrets | ConvertTo-Json), (New-Object System.Text.UTF8Encoding $false))

Write-Host 'Gata: ConnectionStrings:DrumBun si ConnectionStrings:DrumBunTest sunt in user-secrets.' -ForegroundColor Green
