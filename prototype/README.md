# Portfolio first-screen prototype

A local preview of one map holding several projects. It is not part of the
installed plugin: `index.client.tsx` does not pass the overview to `MapScreen`.

```sh
npm ci
npm install --no-save react-dom@19.1.0 react-native-web
node prototype/build.mjs
open prototype/out/ciayn-portfolio.html
```

All data is made up (`fixture.ts`). The focused project view is the real map
screen and graph; the Paseo host, its data and device settings are stand-ins
(`host.tsx`). Append `#ko` to the address for Korean labels.

## Open before this can be a product

- **Task status.** Nodes have `idea`, `active`, `blocked`, `done` and
  `dropped`. Nothing means "in review", and `active` has not been agreed to
  mean "in progress". The preview takes both from the fixture.
- **Project goal.** The map format has no goal field.
- **Attention.** The badge reuses the existing thread badges (approval,
  decision, review). "Review needed" also covers a finished thread that sent no
  report of its own, which may overstate what needs the owner.
