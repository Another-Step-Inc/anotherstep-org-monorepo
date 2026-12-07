export interface SearchProduct {
	id: number;
	name: string;
	slug: string;
	description: string;
	sku: string;
	tags: string[];
	categories: Array<{ name: string; slug: string }>;
	price: string | null;
	image: { src: string; alt: string } | null;
}

interface WooProduct {
	id: number;
	name: string;
	slug: string;
	sku?: string;
	short_description?: string;
	description?: string;
	tags?: Array<{ name: string }>;
	categories?: Array<{ name: string; slug: string }>;
	prices: {
		price: string;
		currency_minor_unit: number;
		currency_prefix: string;
		currency_suffix: string;
	};
	images: Array<{ src: string; alt: string }>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}

function isWooProduct(value: unknown): value is WooProduct {
	return (
		isRecord(value) &&
		typeof value.id === 'number' &&
		typeof value.name === 'string' &&
		typeof value.slug === 'string' &&
		isRecord(value.prices) &&
		typeof value.prices.price === 'string' &&
		typeof value.prices.currency_minor_unit === 'number' &&
		typeof value.prices.currency_prefix === 'string' &&
		typeof value.prices.currency_suffix === 'string' &&
		Array.isArray(value.images) &&
		value.images.every(
			(image) =>
				isRecord(image) && typeof image.src === 'string' && typeof image.alt === 'string',
		) &&
		(value.sku === undefined || typeof value.sku === 'string') &&
		(value.short_description === undefined || typeof value.short_description === 'string') &&
		(value.description === undefined || typeof value.description === 'string') &&
		(value.tags === undefined ||
			(Array.isArray(value.tags) && value.tags.every((tag) => isRecord(tag) && typeof tag.name === 'string'))) &&
		(value.categories === undefined ||
			(Array.isArray(value.categories) &&
				value.categories.every(
					(category) =>
						isRecord(category) &&
						typeof category.name === 'string' &&
						typeof category.slug === 'string',
				)))
	);
}

function plainText(value: string | undefined): string {
	return (value ?? '')
		.replace(/<[^>]*>/g, ' ')
		.replace(/&nbsp;|&#160;/gi, ' ')
		.replace(/&amp;/gi, '&')
		.replace(/&quot;|&#34;/gi, '"')
		.replace(/&#8217;|&#x2019;|&rsquo;/gi, '’')
		.replace(/&#8211;|&#x2013;|&ndash;/gi, '–')
		.replace(/&#8212;|&#x2014;|&mdash;/gi, '—')
		.replace(/\s+/g, ' ')
		.trim();
}

function formatPrice(product: WooProduct): string | null {
	const amount = Number(product.prices.price);
	if (!Number.isFinite(amount) || product.prices.price === '') return null;

	const digits = product.prices.currency_minor_unit;
	const formatted = new Intl.NumberFormat('en-US', {
		minimumFractionDigits: digits,
		maximumFractionDigits: digits,
	}).format(amount / 10 ** digits);

	return `${product.prices.currency_prefix}${formatted}${product.prices.currency_suffix}`;
}

export async function getSearchIndex(wordpressBaseUrl: string): Promise<SearchProduct[]> {
	wordpressBaseUrl = wordpressBaseUrl.replace(/\/+$/, '');
	const endpoint = `${wordpressBaseUrl}/wp-json/wc/store/v1/products?per_page=100&orderby=popularity`;
	const response = await fetch(endpoint);
	if (!response.ok) throw new Error(`WooCommerce returned HTTP ${response.status}`);

	const payload: unknown = await response.json();
	if (!Array.isArray(payload) || !payload.every(isWooProduct)) {
		throw new Error('WooCommerce returned an invalid product list');
	}

	return payload.map((product) => ({
		id: product.id,
		name: product.name,
		slug: product.slug,
		description:
			plainText(product.short_description) ||
			plainText(product.description) ||
			'View this product for more details.',
		sku: product.sku ?? '',
		tags: product.tags?.map((tag) => tag.name) ?? [],
		categories: product.categories ?? [],
		price: formatPrice(product),
		image: product.images[0]
			? { src: product.images[0].src, alt: product.images[0].alt || product.name }
			: null,
	}));
}

export function searchProducts(
	products: SearchProduct[],
	query: string,
	limit = Number.POSITIVE_INFINITY,
): SearchProduct[] {
	const normalizedQuery = query.trim().toLocaleLowerCase();
	if (!normalizedQuery) return [];

	return products
		.map((product, index) => {
			const name = product.name.toLocaleLowerCase();
			const fields = [
				product.sku,
				product.description,
				...product.categories.map((category) => category.name),
				...product.tags,
			].map((field) => field.toLocaleLowerCase());
			const nameMatch = name.includes(normalizedQuery);
			const otherMatch = fields.some((field) => field.includes(normalizedQuery));
			if (!nameMatch && !otherMatch) return null;

			const rank = name === normalizedQuery ? 0 : name.startsWith(normalizedQuery) ? 1 : nameMatch ? 2 : 3;
			return { product, index, rank };
		})
		.filter((match): match is { product: SearchProduct; index: number; rank: number } => match !== null)
		.sort((left, right) => left.rank - right.rank || left.index - right.index)
		.slice(0, Math.max(0, limit))
		.map(({ product }) => product);
}