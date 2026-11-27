// Browser tests for the main flows, on a phone-sized screen: first-run setup, add a vehicle
// with its starter schedule, see a due status on the garage, log a service, update mileage.

import { expect, test, type Page } from '@playwright/test';
import crypto from 'node:crypto';

// The steps build on each other in one fresh instance, so they share one browser page.
test.describe.configure({ mode: 'serial' });

const password = crypto.randomBytes(12).toString('hex');
let page: Page;

test.beforeAll(async ({ browser }) => {
	page = await browser.newPage();
});
test.afterAll(async () => {
	await page.close();
});

test('first-run setup creates the admin and opens the garage', async () => {
	await page.goto('/');
	await expect(page).toHaveURL(/\/setup$/);
	await page.getByLabel('Username').fill('admin');
	await page.getByLabel('Display name').fill('Test Admin');
	await page.getByLabel('Password', { exact: true }).fill(password);
	await page.getByLabel('Confirm password').fill(password);
	await page.getByRole('button', { name: 'Create admin account' }).click();

	await expect(page.getByRole('heading', { name: 'Garage' })).toBeVisible();
	await expect(page.getByText('Your garage is empty.')).toBeVisible();

	// Setup is closed for good once an account exists.
	await page.goto('/setup');
	await expect(page).not.toHaveURL(/\/setup$/);
});

test('add a vehicle and accept the starter schedule', async () => {
	await page.goto('/assets/new');
	await page.getByPlaceholder('e.g. Blue Civic').fill('Test Car');
	await page.getByLabel('Current mileage').fill('42,000');
	await page.getByRole('button', { name: 'Add to garage' }).click();

	await expect(page.getByRole('heading', { name: "Set up Test Car's schedule" })).toBeVisible();
	await expect(page.getByText("check your owner's manual")).toBeVisible();
	await page.getByRole('button', { name: /^Add \d+ items$/ }).click();

	await expect(page.getByRole('heading', { name: 'Test Car' })).toBeVisible();
	await expect(page.getByRole('img', { name: '42,000 mi' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Engine oil and filter' })).toBeVisible();
});

test('an item done long ago shows as overdue on the garage card', async () => {
	await page.getByRole('link', { name: 'Engine oil and filter' }).click();
	await page.getByLabel('On a known date').check();
	await page.getByLabel('Date', { exact: true }).fill('2025-01-15');
	await page.getByLabel(/Reading then/).fill('35000');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Saved.')).toBeVisible();

	await page.goto('/');
	const card = page.locator('.card', { hasText: 'Test Car' });
	await expect(card.locator('.card-status')).toContainText('Overdue');
	await expect(card.locator('.card-status')).toContainText('Engine oil and filter');
});

test('logging the service resets the item', async () => {
	await page.locator('.card', { hasText: 'Test Car' }).getByRole('link').click();
	const oilRow = page.locator('.due-row', { hasText: 'Engine oil and filter' });
	await oilRow.getByRole('link', { name: 'Mark done' }).click();

	await expect(page.getByRole('heading', { name: 'Log service' })).toBeVisible();
	await expect(page.getByRole('checkbox', { name: 'Engine oil and filter' })).toBeChecked();
	await page.getByRole('button', { name: 'Save service' }).click();

	await expect(page.getByRole('heading', { name: /^Service on / })).toBeVisible();
	await page.getByRole('link', { name: 'Overview' }).click();
	await expect(
		page.locator('.due-row', { hasText: 'Engine oil and filter' }).locator('.status-ok')
	).toBeVisible();
});

test('update mileage in a few taps', async () => {
	await page.getByRole('button', { name: 'Update mileage' }).click();
	const box = page.getByLabel(/Reading \(mi\)/);
	await expect(box).toBeFocused();
	await expect(box).toHaveAttribute('inputmode', 'decimal');
	await box.fill('42500');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByRole('img', { name: '42,500 mi' })).toBeVisible();
});

test('a service with a cost appears once in expenses, and search finds it', async () => {
	await page.getByRole('link', { name: 'Log service' }).click();
	await page.getByPlaceholder(/What was done/).fill('Replaced cabin air filter');
	await page.getByLabel(/Total cost/).fill('45.20');
	await page.getByLabel('Tags').fill('diy');
	await page.getByRole('button', { name: 'Save service' }).click();
	await expect(page.getByText('$45.20')).toBeVisible();

	await page.getByRole('link', { name: 'Expenses', exact: true }).click();
	const rows = page.locator('a.row-link', { hasText: '$45.20' });
	await expect(rows).toHaveCount(1);
	await expect(rows).toContainText('from service');

	// The top bar's search button leads to search on a phone.
	await page.getByRole('link', { name: 'Search' }).click();
	await page.getByRole('searchbox', { name: 'Search' }).fill('cabin');
	await page.getByRole('button', { name: 'Search' }).click();
	await expect(
		page.locator('.result', { hasText: 'Replaced cabin air filter' }).first()
	).toBeVisible();
});

test('reports show the spending', async () => {
	await page.goto('/reports');
	await expect(page.getByText('$45.20').first()).toBeVisible();
	await expect(page.getByRole('img', { name: /By month: bar chart/ })).toBeVisible();
});
