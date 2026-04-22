Param(
    [int]$Port = 5000,
    [switch]$NoBrowser
)

Set-Location -Path (Split-Path -Parent $MyInvocation.MyCommand.Path)

$venvPython = Join-Path (Get-Location) ".venv\Scripts\python.exe"
if (Test-Path $venvPython) {
    $python = $venvPython
} else {
    $pythonCommand = Get-Command python -ErrorAction SilentlyContinue
    $python = if ($pythonCommand) { $pythonCommand.Source } else { $null }
}

if (-not $python) {
    Write-Host "No se encontro Python en PATH." -ForegroundColor Red
    exit 1
}

$env:FLASK_APP = "app.py"
$env:FLASK_DEBUG = "0"
$env:APP_DEBUG = "0"
$env:PORT = "$Port"

& $python -c "import flask, pymongo, dotenv" 2>$null
if ($LASTEXITCODE -ne 0) {
    Write-Host "Faltan dependencias. Ejecuta: python -m pip install -r requirements.txt" -ForegroundColor Yellow
    exit 1
}

Write-Host "Levantando World of T-Shirts en http://localhost:$Port ..." -ForegroundColor Cyan

if (-not $NoBrowser) {
    Start-Process "http://localhost:$Port/"
}

& $python app.py
