$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
$docker = Get-Command docker.exe -ErrorAction SilentlyContinue
$dockerPath = if ($docker) { $docker.Source } else {
  Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\resources\bin\docker.exe'
}
if (-not (Test-Path -LiteralPath $dockerPath)) { throw 'Docker Desktop executable was not found.' }

& $dockerPath compose --env-file .env.docker up -d --build --no-deps --wait goods-keeping-admin
if ($LASTEXITCODE -ne 0) { throw 'Docker could not rebuild or start the Admin Panel.' }

$verify = 'const manifest=require("/app/.next/server/app-paths-manifest.json"); for (const route of ["/admin/hierarchy/page","/admin/maintenance/page"]) { if (!manifest[route]) throw Error("Route missing from running build: "+route); }'
& $dockerPath compose --env-file .env.docker exec -T goods-keeping-admin node -e $verify
if ($LASTEXITCODE -ne 0) { throw 'The running Admin Panel is missing a required route.' }

Write-Output 'Admin Panel updated and both routes are present at http://localhost:3002.'
