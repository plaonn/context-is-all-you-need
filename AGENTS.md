# context-is-all-you-need

A Paseo plugin that shows a git-backed idea map with the agent threads that
work on each idea. Read `docs/SPEC.md` before changing behavior.

## This repository is public

- Write everything as if it is published the moment it is committed. History
  stays public even if a file is deleted later.
- Do not add personal or employer data: names, email addresses, company or
  product names of employers, internal hostnames or URLs, absolute home paths,
  tokens, or anything copied from a user's own map data.
- Use neutral examples (`example.com`, `acme/app`, `node-123`).
- User map data never lives here. It lives in a separate map repository that
  the user configures.
- The pre-commit hook `scripts/check-public.sh` blocks common secrets, email
  addresses, home paths and the patterns in the user's local
  `~/.config/ciayn/forbidden-patterns`. Enable it with
  `git config core.hooksPath .githooks`. Passing the hook is not proof of
  safety; review what you add.

## Working rules

- Product-neutral: no feature may require a specific task or issue product.
  External tools connect only through node links (URLs).
- Follow the Paseo plugin contract of the `requirements.paseo` version in
  `paseo-plugin.json`. Client UI uses React Native primitives only.
- Keep `docs/SPEC.md` in sync with behavior in the same change.
