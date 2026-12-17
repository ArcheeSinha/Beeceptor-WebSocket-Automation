const { test, expect } = require('@playwright/test');

const endpointName = requireEnvironment('BEECEPTOR_ENDPOINT');
const webSocketBaseUrl = `wss://${endpointName}.proxy.beeceptor.com`;
const webSocketResponseTimeout = getPositiveNumber('WEBSOCKET_RESPONSE_TIMEOUT', 10000);

const expectedResponse = {
    event: 'pong',
    status: 'success',
    message: 'Hello from Beeceptor'
};
const pingMessage = { event: 'ping' };

function requireEnvironment(name) {
    const value = process.env[name];
    if (!value) throw new Error(`Missing required environment variable: ${name}`);
    return value;
}

function getPositiveNumber(name, fallback) {
    const value = Number(process.env[name] || fallback);
    if (!Number.isFinite(value) || value <= 0) {
        throw new Error(`${name} must be a positive number.`);
    }
    return value;
}

function createRoutePath(testInfo) {
    const timestamp = new Date().toISOString().replace(/[-:.TZ]/g, '');
    const randomSuffix = Math.random().toString(36).slice(2, 8);
    return `/automation-chat-${timestamp}-w${testInfo.workerIndex}-r${testInfo.retry}-${randomSuffix}`;
}

function getRuleRow(page, routePath) {
    return page.locator('.rule-row').filter({
        has: page.getByText(routePath, { exact: true })
    });
}

function getMockRulesModal(page) {
    return page.locator('.modal').filter({
        has: page.locator('#rulesModalLabel')
    });
}

async function openMockRules(page) {
    const mockRulesModal = getMockRulesModal(page);

    if (!await mockRulesModal.isVisible()) {
        await page.locator('a[data-bs-target=".allRules"]').click();
    }

    await expect(mockRulesModal).toBeVisible();
}

async function expectJsonPayload(messageRow, expectedPayload) {
    const payload = await messageRow.locator('td code.text-body').textContent();

    if (!payload) {
        throw new Error('Message event did not contain a JSON payload.');
    }

    expect(JSON.parse(payload)).toEqual(expectedPayload);
}

async function verifyConnectionInConsole(page, routePath) {
    const connection = page.locator('.event-row').filter({
        has: page.locator(`code[title="${routePath}"]`)
    });

    await expect(connection, `Connection was not found for ${routePath}`).toBeVisible();

    const connectionDetails = connection.locator('.event-details');
    if (!await connectionDetails.isVisible()) {
        await connection.locator('.event-header').click();
    }
    await expect(connectionDetails).toBeVisible();

    const messageRows = connectionDetails.locator('tbody tr');
    await expect(messageRows).toHaveCount(2);

    const incomingMessage = messageRows.filter({
        has: page.locator('[aria-label="Client to Beeceptor"]')
    });
    const outgoingMessage = messageRows.filter({
        has: page.locator('[aria-label="Beeceptor to Client"]')
    });

    await expect(incomingMessage).toHaveCount(1);
    await expect(outgoingMessage).toHaveCount(1);
    await expectJsonPayload(incomingMessage, pingMessage);
    await expectJsonPayload(outgoingMessage, expectedResponse);
    await expect(connection.locator('button[title="A rule matched"]')).toBeVisible();
    await expect(outgoingMessage.locator('button[title="View matched behavior"]')).toBeVisible();
}

async function deleteRule(page, routePath) {
    const ruleRow = getRuleRow(page, routePath);
    const deleteButton = ruleRow.locator('button[title="Delete rule"]');

    await expect(deleteButton, `Delete button was not found for ${routePath}`).toBeVisible();
    page.once('dialog', dialog => dialog.accept());
    await deleteButton.click();
    await expect(ruleRow, `Rule ${routePath} was not deleted`).toHaveCount(0);
}

async function getWebSocketResponse(page, url, timeoutMs, pingMessage) {
    return page.evaluate(({ url, timeoutMs, pingMessage }) => new Promise((resolve, reject) => {
        const socket = new WebSocket(url);
        let completed = false;

        const finish = (callback, value) => {
            if (completed) return;
            completed = true;
            clearTimeout(responseTimer);
            socket.close();
            callback(value);
        };

        const responseTimer = setTimeout(() => {
            finish(reject, new Error(`No WebSocket response within ${timeoutMs}ms.`));
        }, timeoutMs);

        socket.onopen = () => socket.send(JSON.stringify(pingMessage));
        socket.onmessage = event => {
            try {
                finish(resolve, JSON.parse(event.data));
            } catch (error) {
                finish(reject, error);
            }
        };
        socket.onerror = () => finish(reject, new Error('WebSocket connection failed.'));
        socket.onclose = () => finish(
            reject,
            new Error('WebSocket closed before a response was received.')
        );
    }), { url, timeoutMs, pingMessage });
}

test('creates, verifies, and deletes a WebSocket reply rule', async ({ page }, testInfo) => {
    const routePath = createRoutePath(testInfo);
    const dashboardUrl = `/console/${endpointName}`;
    let ruleWasCreated = false;
    let testFailure;

    try {
        await test.step('Open the Beeceptor mock rules', async () => {
            await page.goto(dashboardUrl);
            await expect(page).toHaveURL(new RegExp(`/console/${endpointName}`));
            await openMockRules(page);
        });

        await test.step('Create a unique WebSocket route', async () => {
            await page.getByRole('button', { name: 'Toggle Dropdown' }).click();
            await page.getByRole('link', { name: 'WebSocket Route' }).click();
            await page.getByRole('textbox', { name: 'WebSocket path' }).fill(routePath);
            await page.getByRole('button', { name: ' Save' }).click();

            // Attempt cleanup even if the visibility check below fails.
            ruleWasCreated = true;
            await expect(getRuleRow(page, routePath)).toBeVisible();
        });

        await test.step('Configure the route to reply with JSON', async () => {
            const ruleContainer = getRuleRow(page, routePath).locator('..');

            await ruleContainer.getByLabel('Add behavior').selectOption('reply');
            await page.getByLabel('Payload format').selectOption('json');
            await page.getByRole('textbox', { name: 'Response payload' }).fill(
                JSON.stringify(expectedResponse, null, 2)
            );
            await page.getByRole('button', { name: ' Save' }).click();
        });

        await test.step('Send a WebSocket message and verify the response', async () => {
            const response = await getWebSocketResponse(
                page,
                `${webSocketBaseUrl}${routePath}`,
                webSocketResponseTimeout,
                pingMessage
            );

            expect(response, 'WebSocket response did not match the configured JSON payload')
                .toEqual(expectedResponse);
        });

        await test.step('Verify the WebSocket connection in the live console', async () => {
            const mockRulesModal = getMockRulesModal(page);

            await mockRulesModal.locator('button[data-bs-dismiss="modal"]').click();
            await expect(mockRulesModal).toBeHidden();
            await verifyConnectionInConsole(page, routePath);
        });
    } catch (error) {
        testFailure = error;
        throw error;
    } finally {
        if (ruleWasCreated) {
            try {
                await test.step('Delete the WebSocket route created by this test', async () => {
                    await openMockRules(page);
                    await deleteRule(page, routePath);
                });
            } catch (cleanupError) {
                if (testFailure) {
                    // Keep the original failure as the test result, but retain cleanup details.
                    console.error(`Cleanup failed for ${routePath}:`, cleanupError);
                } else {
                    throw cleanupError;
                }
            }
        }
    }
});
