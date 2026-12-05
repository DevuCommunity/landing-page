#!/usr/bin/env bash
# Despliega el backend del evento en la cuenta AWS configurada (CLI).
# Uso: ./deploy.sh            (usa AWS_REGION o la región por defecto del CLI)
set -euo pipefail
cd "$(dirname "$0")"
STACK="${STACK:-devu-objetivos-2027}"
REGION="${AWS_REGION:-$(aws configure get region)}"
ACCOUNT="$(aws sts get-caller-identity --query Account --output text)"
BUCKET="${STACK}-artifacts-${ACCOUNT}-${REGION}"

aws s3api head-bucket --bucket "$BUCKET" --region "$REGION" 2>/dev/null || {
  if [ "$REGION" = "us-east-1" ]; then aws s3api create-bucket --bucket "$BUCKET" --region "$REGION" >/dev/null
  else aws s3api create-bucket --bucket "$BUCKET" --region "$REGION" --create-bucket-configuration LocationConstraint="$REGION" >/dev/null; fi
  aws s3api put-public-access-block --bucket "$BUCKET" --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
}

TMP="$(mktemp -d)"; (cd lambda && zip -q -r "$TMP/fn.zip" index.mjs)
HASH="$(shasum -a 256 "$TMP/fn.zip" | cut -c1-16)"; KEY="lambda/${HASH}.zip"
aws s3 cp "$TMP/fn.zip" "s3://$BUCKET/$KEY" --region "$REGION" --only-show-errors

aws cloudformation deploy --stack-name "$STACK" --template-file template.yaml --region "$REGION" \
  --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset --parameter-overrides CodeBucket="$BUCKET" CodeKey="$KEY"
aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" \
  --query 'Stacks[0].Outputs[].[OutputKey,OutputValue]' --output text
