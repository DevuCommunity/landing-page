#!/usr/bin/env bash
# Sincroniza con Vercel las variables PUBLIC_DALE_* tomando los outputs REALES del stack de CloudFormation.
# Requisitos: AWS CLI con credenciales, Vercel CLI (`npm i -g vercel`), `vercel login` y proyecto enlazado (`vercel link`).
# Son identificadores públicos (terminan en el bundle del navegador): se guardan como "Config", no como secretos.
# Uso: ./sync-vercel-env.sh            (todos los entornos)   |   ENVS=preview ./sync-vercel-env.sh
set -euo pipefail
STACK="${STACK:-devu-objetivos-2027}"
ENVS="${ENVS:-production,preview,development}"
REGION="${AWS_REGION:-$(aws configure get region)}"

out() { aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" \
  --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }

# (compatible con el bash 3.2 de macOS: sin arreglos asociativos)
set_var() { # $1 = nombre de la variable en Vercel, $2 = OutputKey del stack
  local value; value="$(out "$2")"
  [ -n "$value" ] && [ "$value" != "None" ] || { echo "No encontré el output $2 en el stack $STACK" >&2; exit 1; }
  vercel env add "$1" -e "$ENVS" --value "$value" --no-sensitive --force --yes >/dev/null 2>&1
  echo "✓ $1 → $ENVS"
}
set_var PUBLIC_DALE_REGION Region
set_var PUBLIC_DALE_CLIENT_ID UserPoolClientId
set_var PUBLIC_DALE_API_URL ApiUrl
echo "Listo. Para desarrollo local: vercel env pull .env.local --environment development"
