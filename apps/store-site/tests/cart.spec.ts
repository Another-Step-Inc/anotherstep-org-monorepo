import { test, expect } from '@playwright/test';

test('cart page loads', async ({ page }) => {
	await page.goto('/cart');

	await expect(page.locator('body')).toBeVisible();
});

test('cart displays WooCommerce items and updates quantity', async ({ page }) => {
	let quantity = 1;
	const cart = () => ({
		items:
			quantity > 0
				? [
						{
							key: 'shirt-key',
							id: 42,
							name: 'Another Step T-Shirt',
							quantity,
							prices: { price: '2800' },
							totals: { line_total: String(2800 * quantity) },
							images: [{ src: 'https://store.example/shirt.jpg', alt: 'Navy T-shirt' }],
							item_data: [{ key: 'Size', value: 'M' }],
						},
					]
				: [],
		totals: {
			currency_minor_unit: 2,
			currency_prefix: '$',
			currency_suffix: '',
			total_items: String(2800 * quantity),
			total_shipping: '0',
			total_price: String(2800 * quantity),
		},
		needs_shipping: true,
		has_calculated_shipping: true,
	});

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
		if (request.method() === 'POST') {
			const body: unknown = request.postDataJSON();
			expect(request.headers().nonce).toBe('cart-nonce');
			expect(body).toEqual({ key: 'shirt-key', quantity: 2 });
			quantity = 2;
		}
		await route.fulfill({
			status: 200,
			headers: { ...corsHeaders, Nonce: 'cart-nonce' },
			contentType: 'application/json',
			body: JSON.stringify(cart()),
		});
	});

	await page.goto('/cart');
	await expect(page.getByRole('heading', { name: 'Another Step T-Shirt' })).toBeVisible();
	await expect(page.getByText('Size: M')).toBeVisible();
	await expect(page.locator('[data-cart-subtotal]')).toHaveText('$28.00');
	await page.getByRole('button', { name: 'Increase quantity of Another Step T-Shirt' }).click();
	await expect(page.getByText('2', { exact: true })).toBeVisible();
	await expect(page.locator('[data-cart-total]')).toHaveText('$56.00');
	await page.locator('[data-checkout-button]').click();
	await expect(page).toHaveURL(/\/checkout$/);
});

test('cart route adds a product selected on the Astro storefront', async ({ page }) => {
	let added = false;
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
		if (request.method() === 'POST') {
			const body: unknown = request.postDataJSON();
			expect(request.url()).toContain('/cart/add-item');
			expect(body).toEqual({ id: 42, quantity: 2 });
			expect(request.headers().nonce).toBe('cart-nonce');
			added = true;
		}
		await route.fulfill({
			status: 200,
			headers: { ...corsHeaders, Nonce: 'cart-nonce' },
			contentType: 'application/json',
			body: JSON.stringify({
				items: added
					? [
							{
								key: 'shirt-key',
								id: 42,
								name: 'Another Step T-Shirt',
								quantity: 2,
								prices: { price: '2800' },
								totals: { line_total: '5600' },
							},
						]
					: [],
				totals: {
					currency_minor_unit: 2,
					currency_prefix: '$',
					currency_suffix: '',
					total_items: added ? '5600' : '0',
					total_shipping: null,
					total_price: added ? '5600' : '0',
				},
				needs_shipping: false,
				has_calculated_shipping: false,
			}),
		});
	});

	await page.goto(
		`/cart?add-to-cart=42&quantity=2&store_api_url=${encodeURIComponent('http://host.docker.internal:8050/wp-json/wc/store/v1')}`,
	);
	await expect(page).toHaveURL(/\/cart$/);
	await expect(page.getByRole('heading', { name: 'Another Step T-Shirt' })).toBeVisible();
	await expect(page.locator('[data-cart-total]')).toHaveText('$56.00');
});