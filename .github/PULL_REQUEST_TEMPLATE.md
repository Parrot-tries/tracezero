## What changes

<!-- Describe the problem and the change in one or two sentences. -->

## Why

<!-- Link the issue if one exists. Explain the engineering reason. -->

## How it was verified

<!-- Commands you ran and what you observed. Do not claim checks you did not run. -->

- [ ] `npm run typecheck`
- [ ] `npm run lint`
- [ ] `npm test`
- [ ] `npm run build`
- [ ] Manual check (describe):

## Checklist

- [ ] No secrets, tokens or `.env` contents are included.
- [ ] New inputs are validated at the boundary with Zod or an equivalent check.
- [ ] Authorization/ownership checks were considered (cross-user access returns 404).
- [ ] Documentation is updated if behavior, commands or environment variables changed.
- [ ] No journey JavaScript execution, fake metrics or simulated results were added.
