# solace

A code editor for Android phones. Plain js and CodeMirror 6, installs as a web app, works offline.

- `npm i && node build.mjs` puts the hosted version in `dist/` and a single file version in `onefile/`
- every push to the default branch builds it and puts it on https://lovlac3.github.io/solace/, open that in Chrome, then menu > add to home screen
- `node build.mjs --test && node test/ui.cjs` runs the phone sized tests, `SPUD=folder` points at the engine.c and index.html they use
- `node test/unit.mjs` logic, `node test/monkey.cjs 45 1` random fingers, `node test/mutate.mjs unit 200` breaks the code to test the tests

Files live in the browser's storage, which android can clear. Export a zip now and then.
