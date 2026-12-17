# Beeceptor WebSocket Automation

End-to-end automation of Beeceptor's WebSocket mocking functionality using Playwright and JavaScript. The test creates a mock rule, exchanges WebSocket messages, verifies the client response and recorded console activity, and removes the test-created rule.

## Test Workflow

1. **Open an endpoint:** Access an existing Beeceptor Team endpoint using a saved authentication session and open Mock Rules.
2. **Create a WebSocket mock rule:** Generate a unique route path for each execution and save the new WebSocket route.
3. **Configure the rule:** Configure a JSON reply behavior and save it. The test uses the following settings:

   | Setting | Value |
   | --- | --- |
   | Route path | Unique `/automation-chat-...` path |
   | Path matching | Exact match (default) |
   | Handshake | Accept connection (default) |
   | Trigger | When the client sends a message |
   | Action | Send message |
   | Payload format | JSON |
   | Response delay | 0 ms (default) |

4. **Send a WebSocket message:** Use the native JavaScript WebSocket API inside Playwright's `page.evaluate()` to connect to the new route over WSS and send the following JSON:

   ```json
   { "event": "ping" }
   ```

   Receive and parse the server response, then compare it with the expected JSON using a deep equality assertion:

   ```json
   {
     "event": "pong",
     "status": "success",
     "message": "Hello from Beeceptor"
   }
   ```

5. **Inspect the live request console:** Close Mock Rules, locate the connection using its unique route, and expand its details if needed. Verify exactly two recorded message events, the client-to-Beeceptor ping payload, the Beeceptor-to-client pong payload, the matched-rule indicator, and the outgoing matched-behavior indicator. All message assertions are scoped to the current connection.
6. **Clean up:** Reopen Mock Rules, delete only the rule created by the current test, and assert its removal. Cleanup is attempted in a `finally` block even if a test assertion fails.

## Tech Stack

- JavaScript and Node.js
- Playwright Test
- Native WebSocket API
- Beeceptor
- dotenv

## Project Structure

```text
Beeceptor-WebSocket-Automation/
├── tests/
│   └── websocket.spec.js
├── playwright.config.js
├── package.json
├── package-lock.json
├── .env.example
├── .gitignore
└── README.md
```

Local-only files include `.env` and `playwright/.auth/user.json`.

## Prerequisites

- Node.js 22 (tested version) and npm
- Google Chrome
- Beeceptor account with access to an existing Team endpoint supporting WebSocket mocking

## Setup

Clone this repository, open its root directory in a terminal, and install dependencies:

```bash
npm ci
```

### Environment Configuration

Copy `.env.example` to `.env` (Windows PowerShell):

```powershell
Copy-Item .env.example .env
```

Set `BEECEPTOR_ENDPOINT` to your endpoint name, without the domain. The WebSocket URL is constructed automatically using the Team endpoint domain (`proxy.beeceptor.com`).

| Variable | Purpose |
| --- | --- |
| `BEECEPTOR_ENDPOINT` | Existing endpoint name |
| `BEECEPTOR_APP_BASE_URL` | Dashboard base URL (`https://app.beeceptor.com`) |
| `AUTH_STORAGE_STATE` | Local saved authentication state path |
| `PLAYWRIGHT_TEST_TIMEOUT` | Overall test timeout in milliseconds |
| `PLAYWRIGHT_ACTION_TIMEOUT` | Browser action timeout in milliseconds |
| `WEBSOCKET_RESPONSE_TIMEOUT` | WebSocket response timeout in milliseconds |

Use the defaults in `.env.example` for the remaining settings unless adjustments are needed.

### Authentication

Create the local authentication directory (PowerShell):

```powershell
New-Item -ItemType Directory -Force playwright/.auth
```

Launch Playwright Codegen:

```bash
npx playwright codegen --channel=chrome --save-storage=playwright/.auth/user.json https://app.beeceptor.com/
```

Sign in to Beeceptor, open your endpoint dashboard, and close the Codegen browser to save the session. If the session expires, repeat this process. If you customize `AUTH_STORAGE_STATE`, use the corresponding path when saving the session.

## Running the Test

Run the complete test:

```bash
npm test
```

Run with a visible browser:

```bash
npm test -- --headed
```

Open Playwright UI mode:

```bash
npm run test:ui
```

Run three consecutive executions:

```bash
npm test -- --repeat-each=3 --workers=1
```

View the HTML report:

```bash
npx playwright show-report
```

## Testing Strategy and Implementation Decisions

- **UI automation:** Creates and configures the rule through the Beeceptor dashboard.
- **Client-side verification:** Validates the actual WebSocket response, including JSON content and response timeout handling.
- **Console verification:** Independently checks the recorded message directions, payloads, event count and rule/behavior indicators in the dashboard.
- **Test isolation:** Unique route paths and route-specific selectors prevent interference with existing rules and previous connections.
- **Shared test data:** The same ping payload is used for message transmission and console assertions.
- **Synchronization:** Playwright assertions wait for relevant UI elements without fixed delays.
- **Cleanup:** `try...finally` attempts rule deletion and preserves the original test error if cleanup also fails.
- **Debugging:** Named test steps, HTML reports and failure traces help identify failures.

## Test Results

The final implementation, including live console verification, passed three consecutive Chromium executions:

| Run | Duration | Result |
| --- | ---: | --- |
| 1 | 25.3 s | Passed |
| 2 | 17.6 s | Passed |
| 3 | 16.7 s | Passed |

Overall result: **3 passed (1.3 minutes)**, including runner overhead.

An earlier version was also tested with an intentionally incorrect expected response, confirming that the assertion detected the mismatch and generated a failure trace. The correct assertion was restored afterward.

## Security and Limitations

- Login credentials are not hardcoded. Keep `.env`, saved authentication state and generated reports private.
- The test requires an authenticated session and an existing Team endpoint.
- Dashboard selectors may need updates if the Beeceptor interface changes.
- Cleanup is attempted on failure, but browser termination or an overall test timeout may interrupt it. Cleanup following an intentional failure of the new console verification step has not been separately tested.
- The test verifies a single JSON reply scenario; it does not cover every WebSocket mocking behavior.

## Author

Archee Sinha
