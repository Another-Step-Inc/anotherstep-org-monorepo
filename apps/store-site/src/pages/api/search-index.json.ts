import type { APIRoute } from 'astro';
import { getSearchIndex } from '../../lib/search';

export const GET: APIRoute = async () => {
	const wordpressBaseUrl =
		import.meta.env.PUBLIC_WORDPRESS_API_URL || 'http://host.docker.internal:8050';
	try {
		return new Response(JSON.stringify(await getSearchIndex(wordpressBaseUrl)), {
			headers: {
				'Content-Type': 'application/json; charset=utf-8',
				'Cache-Control': 'public, max-age=300',
			},
		});
	} catch (error) {
		console.error('Failed to build WooCommerce search index:', error);
		return new Response(JSON.stringify({ error: 'Product search is temporarily unavailable.' }), {
			status: 503,
			headers: { 'Content-Type': 'application/json; charset=utf-8' },
		});
	}
};
