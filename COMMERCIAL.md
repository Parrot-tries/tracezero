# TRACEZERO commercial support and deployment

TRACEZERO is MIT-licensed open source. You can clone it, run it, modify it and deploy it without paying for a license. The paid plans below are optional services from the maintainer for teams that want a working deployment and a named person to call when something needs attention.

The source stays MIT under every plan. Paid work does not add license gates, seat checks or code that phones home.

## Plans

| Plan | Price | Best for | What you get |
| --- | --- | --- | --- |
| Community | $0 | Developers evaluating or self-hosting | Full source, all 15 journey actions, visual baselines, worker, CLI, GitHub Actions workflow, docs and public issue tracker |
| Commercial launch | $490 one-time | A team that needs TRACEZERO running against its own application | Remote deployment of the dashboard, API and Playwright worker; environment hardening; smoke verification of two journeys; written handover notes; 30 days of email support |
| Maintainer support | $149/month | A team already running TRACEZERO | Priority email support, upgrade reviews, regression triage for failed runs, and two new journey definitions per month; cancel any month |

Prices are in USD. Cloud hosting, database and object-storage bills are paid by you directly to those providers and are not included.

## Commercial launch scope

Before payment we agree on a short written scope. A typical launch covers:

1. **Scoping call (30 minutes).** Confirm the target application URLs, hosting accounts, database and evidence-storage choices, and who will own the deployment.
2. **Dashboard and API deployment.** Deploy `apps/web` using the prepared Vercel configuration or an equivalent Node.js host, with HTTPS, `NEXT_PUBLIC_APP_URL`, and `TRACEZERO_ALLOW_LOCAL_ORIGINS=false`.
3. **Worker deployment.** Build and run the Chromium worker from `apps/worker/Dockerfile` on your container host, pointed at the same database and evidence store.
4. **Database and evidence wiring.** Configure the database and local or S3-compatible evidence storage for the chosen topology. The repository documents a PostgreSQL + S3 production path that is not exercised in the public workspace; if you need that path, it is validated during the engagement or the gap is stated in writing.
5. **Auth and environment hardening.** Set a strong `SESSION_SECRET`, leave `TRACEZERO_ENABLE_DEMO_LOGIN` unset or `false`, configure auth rate-limit values for your traffic, and verify `/api/health` and login throttling.
6. **Smoke verification.** Run two journeys against your application (or the demo store) through the real worker and confirm stored evidence, reports and cleanup commands work.
7. **Handover.** Written notes covering the deployment layout, environment variables, migration and upgrade steps, backup expectations, and known limitations.

## Maintainer support scope

The monthly plan includes:

- Priority email replies within two business days.
- Review of dependency and runtime upgrades before you apply them.
- Triage of failed executions where you can share the report or error summary, with a determination of whether the cause is a journey definition, the target application, or TRACEZERO itself.
- Up to two new journey JSON definitions per month, validated against your target application.
- A monthly note on relevant fixes or release changes.

## Not included

- Custom feature development, new browser engines, SSO, roles or multi-tenant billing. These can be quoted separately.
- A 24/7 on-call rotation or a response-time guarantee shorter than two business days.
- Hosting-provider outages, third-party application bugs, or credentials and cloud accounts.
- Emergency work outside the agreed scope.

## How to start

Email **sugatbhattarai15@gmail.com** with the subject `TRACEZERO commercial` and include:

- The plan you want (launch or monthly support).
- The application URL or a short description of the product you test.
- Your preferred hosting environment, if already chosen.
- Any deadline or compliance constraints.

You will get a reply within two business days with a short scope and an invoice. Monthly support is invoiced by email; this repository and its landing page do not process card payments.

## Current verification status

Read [docs/deployment.md](docs/deployment.md) and [KNOWN_ISSUES.md](KNOWN_ISSUES.md) before buying. The local product and its automated tests are verified in the repository. The Vercel and container configurations are prepared but were not deployed to live services in the public workspace, and the PostgreSQL and S3 paths are documented but not exercised there. A launch engagement validates the chosen topology against your accounts and states anything that remains unverified.

## License

The software remains under the [MIT License](LICENSE). These services are separate from the license and do not restrict your rights to the code.
