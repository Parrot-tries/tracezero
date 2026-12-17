# Journey format (schema version 1)

A journey is a JSON document. It describes browser actions and deterministic assertions in order. TRACEZERO never runs JavaScript from a journey; only the actions listed below can execute. Definitions are validated with Zod at every boundary (editor/API save, validate endpoint, execute endpoint, worker before running, CLI before running).

## Top-level fields

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `version` | number | yes | Must be `1`. Other versions are rejected. |
| `name` | string | yes | 1–120 characters after trimming. |
| `description` | string | no | Up to 1000 characters. |
| `baseUrl` | string | no | Optional override (up to 500 chars). Relative navigation paths resolve against this value or, when absent, the project base URL. Its origin must be allowed by the project's URL policy. |
| `steps` | array | yes | 1–100 steps. Each step is a strict object. |

Unknown fields on the journey or on any step are rejected. Step IDs must be unique within a journey and match `[A-Za-z0-9][A-Za-z0-9_-]{0,63}` (they become `stepKey` values in reports and baselines).

## Step fields

| Field | Used by | Rules |
| --- | --- | --- |
| `id` | all | Unique step identifier matching `[A-Za-z0-9][A-Za-z0-9_-]{0,63}`. |
| `action` | all | One of the 15 supported actions. |
| `label` | all | Optional human description (up to 120 chars) shown in reports. |
| `timeoutMs` | all | Optional per-step timeout, 100–60000 ms. Capped by the remaining global timeout. Defaults to the project step timeout. |
| `retries` | all | Optional extra attempts, 0–3. Assertions are never retried; retries apply to non-assertion actions. Defaults to project retries. |
| `selector` | click, fill, select, check, uncheck, wait, assertVisible, assertHidden, assertText, assertCount, assertEnabled, assertDisabled | CSS selector (or Playwright selector) up to 500 chars. |
| `url` | navigate | Non-empty string up to 2000 chars. Relative paths or absolute `http`/`https` URLs. Any other scheme (for example `javascript:`) is rejected at schema validation. |
| `value` | fill, select | Required for fill/select. Text to type or option value/label (up to 5000 chars; may be empty for fill). |
| `expectedText` | assertText | Required expected text (up to 2000 chars). |
| `matchMode` | assertText | `contains` (default) or `exact`. |
| `expectedUrl` | assertUrl | Required expected URL, path or pattern (1–2000 chars). |
| `urlMatch` | assertUrl | `contains` (default), `exact` or `pattern` (`*` wildcards). In `exact` mode a relative value is compared with `pathname + search`; an absolute value is compared with the full URL (trailing slash ignored). |
| `expectedCount` | assertCount | Required integer, 0–1000. |
| `fullPage` | screenshot | Optional boolean; `true` captures the full scrollable page instead of the viewport. |

## Actions

| Action | Meaning | Success condition |
| --- | --- | --- |
| `navigate` | Open a URL resolved against the base URL. | URL allowed by the policy, navigation completes, HTTP status < 400. Non-2xx/3xx (>=400) is `NAVIGATION_ERROR`. Blocked origins/destinations are `POLICY_VIOLATION`. |
| `click` | Click the first element matching `selector`. | Element exists, is visible and enabled, click completes within timeout. |
| `fill` | Replace the value of an input/textarea with `value`. | Element accepts input within timeout. |
| `select` | Select an option in a `<select>` by value or label (`value`). | Option exists and is selected. |
| `check` / `uncheck` | Set a checkbox to checked / unchecked. | Element reaches the desired state. |
| `wait` | Wait for the element to become visible. | Element visible within timeout. |
| `assertVisible` | Assert the element is visible. | Visible within timeout; otherwise `ASSERTION_FAILED` with expected `visible` and actual `not visible`. |
| `assertHidden` | Assert the element is hidden or detached. | Hidden within timeout; otherwise `ASSERTION_FAILED`. |
| `assertText` | Assert the element's trimmed text contains or equals `expectedText`. | Polls until the match or timeout. Missing element → `ELEMENT_NOT_FOUND`; mismatched text → `ASSERTION_FAILED` with expected and actual text. |
| `assertUrl` | Assert the current page URL satisfies `expectedUrl` with `urlMatch`. | Polls until match or timeout; otherwise `ASSERTION_FAILED` with expected rule and actual URL. |
| `assertCount` | Assert the number of elements matching `selector`. | Count equals `expectedCount` before timeout; otherwise `ASSERTION_FAILED`. |
| `assertEnabled` / `assertDisabled` | Assert the element is enabled / disabled. | State matches before timeout; otherwise `ASSERTION_FAILED`. |
| `screenshot` | Capture PNG evidence tied to this step. | Screenshot stored. A failing screenshot step records the error; screenshots from other steps/failures follow the project policy. |

Assertions are evaluated once per attempt after polling the condition until the step timeout; they are not retried by the retry policy.

## Example

```json
{
  "version": 1,
  "name": "Complete checkout",
  "description": "A signed-in shopper adds a product, checks out with a saved address, accepts the terms and sees an order confirmation.",
  "steps": [
    { "id": "step-1", "action": "navigate", "url": "/products/signal-keyboard" },
    { "id": "step-2", "action": "click", "selector": "[data-testid='add-to-cart']" },
    { "id": "step-3", "action": "navigate", "url": "/login" },
    { "id": "step-4", "action": "fill", "selector": "[data-testid='login-email']", "value": "demo@store.test" },
    { "id": "step-5", "action": "fill", "selector": "[data-testid='login-password']", "value": "demo1234" },
    { "id": "step-6", "action": "click", "selector": "[data-testid='login-submit']" },
    { "id": "step-7", "action": "assertUrl", "expectedUrl": "/account", "urlMatch": "contains" },
    { "id": "step-8", "action": "navigate", "url": "/checkout" },
    { "id": "step-9", "action": "assertText", "selector": "[data-testid='checkout-total']", "expectedText": "$149.00" },
    { "id": "step-10", "action": "check", "selector": "[data-testid='terms']" },
    { "id": "step-11", "action": "click", "selector": "[data-testid='place-order']" },
    { "id": "step-12", "action": "assertVisible", "selector": "[data-testid='order-confirmation']" },
    { "id": "step-13", "action": "screenshot", "label": "Capture order confirmation" }
  ]
}
```

The real example files in `examples/journeys/` are longer and include intermediate assertions. They are the reference set used by the demo and CI.

## Validation errors

`validateJourney` returns `{ ok: true, journey }` or `{ ok: false, errors: [{ path, message }] }`. Paths are precise: `steps[2].selector`, `steps[1].expectedText`, `steps[4].id`, `name`, `steps`. Examples of messages:

- `Journey "steps" must be an array.` (also: `A journey can have at most 100 steps.`)
- `Field "script" is not used by action "click".`
- `A journey needs at least one step.`
- `Unsupported action type "runScript". Supported actions: navigate, click, fill, ...`
- `Duplicate step id "step-1" (first used by step 1).`
- `URL scheme "javascript" is not allowed. Navigate URLs must use http, https or a relative path.`

The API returns 422 `INVALID_JOURNEY` with `details: ["steps[0].action: ..."]` when a stored definition cannot be saved or run.

## URL policy validation (beyond the schema)

On save/validate the web app runs `checkJourneyPolicy` offline: every `navigate` URL is resolved against the journey/project base URL and checked against the origin allowlist (base origin + project `allowedOrigins`), loopback rules (`TRACEZERO_ALLOW_LOCAL_ORIGINS`) and address classification for literal IPs and `localhost`. On execution the same check runs with real DNS resolution before a queued execution is created, and again at run time before navigation and for every browser request (covers redirects and subresources).

Relative URLs that resolve outside the allowed origins (for example `//evil.example`) are rejected. URLs with embedded credentials are rejected.

## Templates

`JOURNEY_TEMPLATES` in `packages/journey-schema/src/templates.ts` provides starter step lists (blank, navigation, form, login/checkout, assertions, screenshot/capture, intentional-failure examples). They are ordinary valid journeys and can be edited freely in the editor.

## Versioning

The schema version is `version: 1`. New action types or breaking field changes require a new version and explicit validation/migration logic; the loader rejects unknown versions instead of guessing. Existing stored definitions remain readable as long as version 1 is supported.
