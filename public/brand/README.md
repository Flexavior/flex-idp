# Brand assets (Google OAuth verification)

Place **`logo.png`** here (recommended **120×120** px, square). It is served at:

`{IDP_ISSUER}/brand/logo.png`

Example: `https://flexidp.flexavior.com/brand/logo.png`

Until `logo.png` exists, pages reference that URL; you can set `IDP_LOGO_URL` to another HTTPS image or temporarily use `logo.svg` via:

`IDP_LOGO_URL=https://flexidp.flexavior.com/brand/logo.svg`