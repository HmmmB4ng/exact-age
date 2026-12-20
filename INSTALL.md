# Installation (Windows)

## Just use it (no installs)
1. Open the `PROJECT-01\site` folder.
2. Double-click `index.html`. It opens in Chrome or Edge.

## Run the automatic tests (needs Node.js)
1. Check Node.js: open Command Prompt, type `node --version`. If you see a version (18 or newer), skip to step 3.
2. If not installed: download the free **LTS** version from https://nodejs.org and install with default options.
3. In Command Prompt:
   ```
   cd %USERPROFILE%\Desktop\52-WEEK-PROJECTS\PROJECT-01
   npm test
   ```
   Expected ending: `# pass 12` and `# fail 0`.

## Browser layout checks (optional, developer)
```
cd %USERPROFILE%\Desktop\52-WEEK-PROJECTS\PROJECT-01
npm install --no-save playwright
npx playwright install chromium
npm run test:ui
```
Expected ending: `All UI checks passed`. Screenshots go to `tests\screenshots\`.
