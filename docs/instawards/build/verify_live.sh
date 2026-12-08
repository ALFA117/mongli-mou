#!/usr/bin/env bash
# Checks that the live site matches what the Instawards application says. Read-only GET requests only:
# it creates nothing, moves no funds and sends no form. Run it after deploying, before submitting.
#
#   bash docs/instawards/build/verify_live.sh                       # production
#   bash docs/instawards/build/verify_live.sh http://localhost:3019  # a local `next start`
set -u
BASE="${1:-https://mongli-mou.vercel.app}"
fail=0
pass=0

check() { # name, command that must succeed
  if eval "$2" >/dev/null 2>&1; then
    pass=$((pass + 1)); printf 'OK    %s\n' "$1"
  else
    fail=$((fail + 1)); printf 'FALLA %s\n' "$1"
  fi
}
status() { curl -s -o /dev/null -w '%{http_code}' --max-time 25 "$BASE$1"; }
body() { curl -s --max-time 25 "$BASE$1"; }

EN="$(body /en)"
check "/en responde 200" '[ "$(status /en)" = 200 ]'
check "/en es para revisores de Instawards" 'grep -q "Instawards" <<<"$EN"'
check "/en ya no dice «For SCF reviewers»" '! grep -q "For SCF reviewers" <<<"$EN"'
check "/en ya no menciona una solicitud del SCF inexistente" '! grep -q "Stellar Community Fund application" <<<"$EN"'
check "/en dice 330+ pruebas" 'grep -q "330+" <<<"$EN"'
check "/en tiene el quickstart" 'grep -q "quickstart" <<<"$EN"'
check "/en dice que el SPEI es simulado" 'grep -q "simulated in this beta" <<<"$EN"'
check "/en no promete CI en GitHub sin repo" '! grep -q "run in GitHub Actions on every pull request" <<<"$EN" || grep -q "github.com" <<<"$EN"'
check "/evidencia responde 200" '[ "$(status /evidencia)" = 200 ]'
check "/estado responde 200" '[ "$(status /estado)" = 200 ]'
check "GET /api/v1/evidence trae conteos" 'body "/api/v1/evidence?limit=5" | grep -q "\"counts\""'
check "GET /api/v1/status trae la tesorería" 'body /api/v1/status | grep -q "\"treasury\""'
check "GET /api/v1/ramp/evidence responde 200" '[ "$(status /api/v1/ramp/evidence)" = 200 ]'
check "/api/v1/nada → 404 en JSON" '[ "$(status /api/v1/nada)" = 404 ] && body /api/v1/nada | grep -q "not_found"'
check "/api/v1/customers (beta) → 501" '[ "$(status /api/v1/customers)" = 501 ]'
check "/quote acepta amountMxn" '[ "$(status "/api/v1/quote?amountMxn=500&to=USDC")" = 200 ]'
check "/reclamar/abc → 404" '[ "$(status /reclamar/abc)" = 404 ]'
check "/desarrolladores/sdk sin marcador de repo" '! body /desarrolladores/sdk | grep -q "URL del repositorio"'
check "/openapi.json incluye /evidence" 'body /openapi.json | grep -q "\"/evidence\""'
check "stellar.toml declara testnet" 'body /.well-known/stellar.toml | grep -q "Test SDF Network"'
check "POST-only: GET /api/v1/payments → 405" '[ "$(status /api/v1/payments)" = 405 ]'
check "/en declara <html lang=\"en\">" 'grep -q "<html lang=\"en\"" <<<"$EN"'
check "/ declara <html lang=\"en\"> (inglés por omisión)" 'body / | grep -q "<html lang=\"en\""'
check "/es declara <html lang=\"es-MX\">" '[ "$(status /es)" = 200 ] && body /es | grep -q "<html lang=\"es-MX\""'
check "/es/rampas responde 200 en español" '[ "$(status /es/rampas)" = 200 ] && body /es/rampas | grep -q "<html lang=\"es-MX\""'
check "/ruta-inventada → 404" '[ "$(status /ruta-inventada-qa)" = 404 ]'
check "/es/ruta-inventada → 404" '[ "$(status /es/ruta-inventada-qa)" = 404 ]'
check "/en/no-existe → 404" '[ "$(status /en/no-existe-qa)" = 404 ]'

printf '\n%s correctas, %s con falla (%s)\n' "$pass" "$fail" "$BASE"
[ "$fail" = 0 ]
