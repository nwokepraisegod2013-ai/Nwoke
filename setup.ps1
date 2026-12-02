$ErrorActionPreference = "Stop"
Write-Host "Nwoke setup" -ForegroundColor Cyan
if (-not (Test-Path ".env")) {
  Copy-Item ".env.example" ".env"
  Write-Host "Created .env. Add your PostgreSQL, Clerk and Gemini credentials, then rerun setup.ps1."
  notepad .env
  exit
}
npm install
npx prisma generate
npx prisma migrate dev --name init
Write-Host "Setup complete. Run: npm run dev" -ForegroundColor Green
