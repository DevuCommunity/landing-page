# Backend de «Dale, dale, dale · Alcanza tu objetivo»

API serverless para la página `/events/dale-dale-dale-alcanza-tu-objetivo-2026`:

- **Cognito** (user pool, tier Essentials): inicio de sesión sin contraseña con código por correo (`EMAIL_OTP`).
- **API Gateway HTTP API + Lambda** (`lambda/index.mjs`, Node 22, sin dependencias).
- **DynamoDB** (on-demand, una sola tabla): perfiles, propósitos (`USER#<sub>` / `GOAL#<id>`), muro público (`WALL`) y tips (`TIPS`).

## Despliegue

Requiere AWS CLI con credenciales. Es idempotente:

```bash
./infra/objetivos/deploy.sh
```

Al final imprime `ApiUrl`, `UserPoolClientId`, etc. El front los lee de `src/modules/dale/lib/config.js`
(o de `PUBLIC_DALE_API_URL`, `PUBLIC_DALE_CLIENT_ID`, `PUBLIC_DALE_REGION`). No son secretos.

## Notas

- Correos: usa el remitente por defecto de Cognito (límite de ~50 correos/día). Para más volumen, configura SES (`EmailConfiguration`).
- Límites: 5 propósitos y 3 tips por persona; fotos ≤ ~95 KB (se comprimen en el navegador).
- Privacidad: el correo nunca se publica; el muro muestra el nombre público que elija cada persona.

## Realidad aumentada

- Target: `public/assets/ar/calendario-2027.jpg` → compilado en `calendario-2027.mind`.
  Para recompilar: `node scripts/ar/compile-server.mjs` y abrir `http://localhost:4455/scripts/ar/compile.html`.
- MindAR 1.2.5 (MIT) está vendorizado en `public/assets/ar/vendor/` porque el paquete npm depende de `canvas` (módulo nativo).
- Trofeos 3D: `node scripts/models/build-trophies.mjs` regenera los `.glb` de `public/assets/trophies/`.
