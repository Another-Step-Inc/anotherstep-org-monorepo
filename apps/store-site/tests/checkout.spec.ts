import { expect, test } from '@playwright/test';

const address = {
	first_name: '',
	last_name: '',
	company: '',
	address_1: '',
	address_2: '',
	city: '',
	state: 'NY',
	postcode: '',
	country: 'US',
	email: '',
	phone: '',
};

function makeCart(paymentMethods: string[]) {
	return {
		items: [
			{
				key: 'backpack-key',
				name: 'Another Step Backpack',
				quantity: 1,
				prices: { price: '2800' },
				totals: { line_total: '2800' },
				images: [{ src: 'https://store.example/backpack.jpg', alt: 'Backpack' }],
			},
		],
		payment_methods: paymentMethods,
		shipping_rates: [],
		needs_payment: true,
		needs_shipping: false,
		totals: {
			currency_minor_unit: 2,
			currency_prefix: '$',
			currency_suffix: '',
			total_items: '2800',
			total_shipping: null,
			total_tax: '0',
			total_price: '2800',
		},
	};
}

test('checkout updates customer details and places the order through WooCommerce', async ({ page }) => {
	let placedOrder: unknown;

	await page.route('**/wp-json/wc/store/v1/**', async (route) => {
		const request = route.request();
		const origin = request.headers().origin ?? 'http://host.docker.internal:4322';
		const corsHeaders = {
			'Access-Control-Allow-Origin': origin,
			'Access-Control-Allow-Credentials': 'true',
			'Access-Control-Allow-Headers': 'Accept, Content-Type, Nonce',
			'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
			'Access-Control-Expose-Headers': 'Nonce',
		};

		if (request.method() === 'OPTIONS') {
			await route.fulfill({ status: 204, headers: corsHeaders });
			return;
		}

		const path = new URL(request.url()).pathname;
		let response: unknown;
		if (path.endsWith('/cart')) {
			response = makeCart(['cod']);
		} else if (path.endsWith('/checkout') && request.method() === 'GET') {
			response = { billing_address: address, shipping_address: address };
		} else if (path.endsWith('/cart/update-customer')) {
			expect(request.headers().nonce).toBe('checkout-nonce');
			const body: unknown = request.postDataJSON();
			expect(body).toMatchObject({
				billing_address: {
					first_name: 'Alex',
					last_name: 'Buyer',
					email: 'alex@example.com',
					country: 'US',
				},
				shipping_address: {
					first_name: 'Alex',
					last_name: 'Buyer',
					country: 'US',
				},
			});
			response = makeCart(['cod']);
		} else if (path.endsWith('/checkout') && request.method() === 'POST') {
			expect(request.headers().nonce).toBe('checkout-nonce');
			placedOrder = request.postDataJSON();
			response = {
				order_id: 125,
				order_number: '1005',
				status: 'processing',
				payment_result: { payment_status: 'success' },
			};
		} else {
			throw new Error(`Unexpected WooCommerce Store API request: ${request.method()} ${path}`);
		}

		await route.fulfill({
			status: 200,
			headers: { ...corsHeaders, Nonce: 'checkout-nonce' },
			contentType: 'application/json',
			body: JSON.stringify(response),
		});
	});

	await page.goto('/checkout');
	await expect(page.getByRole('heading', { name: 'Checkout' })).toBeVisible();
	await page.locator('[data-billing-field="first_name"]').fill('Alex');
	await page.locator('[data-billing-field="last_name"]').fill('Buyer');
	await page.locator('[data-billing-field="email"]').fill('alex@example.com');
	await page.locator('[data-billing-field="address_1"]').fill('10 Main Street');
	await page.locator('[data-billing-field="city"]').fill('New City');
	await page.locator('[data-billing-field="postcode"]').fill('10901');
	await page.getByRole('button', { name: /Review delivery & payment/ }).click();
	await page.getByRole('button', { name: /Place order/ }).click();

	await expect(page.getByRole('heading', { name: 'Thank you for your order!' })).toBeVisible();
	await expect(page.getByText('Your order number is 1005.')).toBeVisible();
	expect(placedOrder).toMatchObject({
		payment_method: 'cod',
		billing_address: { first_name: 'Alex', email: 'alex@example.com' },
	});
});

test('checkout does not allow paid orders when WooCommerce has no available payment method', async ({
	page,
}) => {
	await page.route('**/wp-json/wc/store/v1/**', async (route) => {
		const request = route.request();
		const origin = request.headers().origin ?? 'http://host.docker.internal:4322';
		const corsHeaders = {
			'Access-Control-Allow-Origin': origin,
			'Access-Control-Allow-Credentials': 'true',
			'Access-Control-Allow-Headers': 'Accept, Content-Type, Nonce',
			'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
			'Access-Control-Expose-Headers': 'Nonce',
		};
		if (request.method() === 'OPTIONS') {
			await route.fulfill({ status: 204, headers: corsHeaders });
			return;
		}
		const path = new URL(request.url()).pathname;
		const response = path.endsWith('/cart/update-customer')
			? makeCart([])
			: path.endsWith('/cart')
				? makeCart([])
				: { billing_address: address, shipping_address: address };
		await route.fulfill({
			status: 200,
			headers: { ...corsHeaders, Nonce: 'checkout-nonce' },
			contentType: 'application/json',
			body: JSON.stringify(response),
		});
	});

	await page.goto('/checkout');
	await page.locator('[data-billing-field="first_name"]').fill('Alex');
	await page.locator('[data-billing-field="last_name"]').fill('Buyer');
	await page.locator('[data-billing-field="email"]').fill('alex@example.com');
	await page.locator('[data-billing-field="address_1"]').fill('10 Main Street');
	await page.locator('[data-billing-field="city"]').fill('New City');
	await page.locator('[data-billing-field="postcode"]').fill('10901');
	await page.getByRole('button', { name: /Review delivery & payment/ }).click();
	await expect(page.getByRole('alert')).toContainText(
		'The store administrator must configure a WooCommerce gateway',
	);
	await expect(page.getByRole('button', { name: /Place order/ })).toBeDisabled();
});
