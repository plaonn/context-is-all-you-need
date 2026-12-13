# Map screen preview

Builds the real map screen into one HTML file that runs in a browser without
Paseo.

```sh
npm ci
npm install --no-save react-dom@19.1.0 react-native-web
node prototype/build.mjs
open prototype/out/ciayn-portfolio.html
```

All data is made up (`fixture.ts`). The Paseo host, its data and device
settings are stand-ins (`host.tsx`). Append `#ko` to the address for Korean
labels, `?android` to act as Android (`__osBack()` in the console), `?sparse` for a barely filled map, or `?broken` for a failed read.
