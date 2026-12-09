# Destiny 2 God Roll Finder

An independent mobile application for searching Destiny 2 weapons, perks, and god rolls.

## Tech Stack

- React Native
- TypeScript
- Expo
- Expo Router
- SQLite (planned)
- Bungie API (planned)

## Prerequisites

- Node.js 24.23.0
- NVM
- npm
- Expo Go on a compatible mobile device

## Local Development

```bash
nvm use
npm ci
npx expo start
```

Scan the generated QR code to open the application in Expo Go.

## Local Validation

```bash
npm run typecheck
npm run lint
node scripts/verify-eslint.cjs
```

Use `npm run lint:fix` to apply ESLint's automatic fixes. The fixture command checks that valid examples pass and that invalid examples trigger the expected rules.

## Documentation

- [MVP Requirements](./MVP.md)
- [Coding Standards](./CODING_STANDARDS.md)

## Project Status

Currently in initial development.

## Disclaimer

This is an unofficial fan-made application and is not affiliated with or endorsed by Bungie.
