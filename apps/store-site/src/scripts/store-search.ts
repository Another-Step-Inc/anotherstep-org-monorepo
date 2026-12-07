import { searchProducts, type SearchProduct } from '../lib/search';

const searchIndexUrl = '/api/search-index.json';
let searchIndexPromise: Promise<SearchProduct[]> | undefined;

function loadSearchIndex(): Promise<SearchProduct[]> {
	searchIndexPromise ??= fetch(searchIndexUrl).then(async (response) => {
		if (!response.ok) throw new Error('Product search is temporarily unavailable.');
		const products: unknown = await response.json();
		if (!Array.isArray(products)) throw new Error('Product search returned an invalid response.');
		return products as SearchProduct[];
	});
	return searchIndexPromise;
}

function setSuggestionsOpen(
	input: HTMLInputElement,
	list: HTMLUListElement,
	open: boolean,
): void {
	list.hidden = !open;
	list.classList.toggle('hidden', !open);
	input.setAttribute('aria-expanded', String(open));
}

function makeSuggestion(product: SearchProduct): HTMLLIElement {
	const item = document.createElement('li');
	item.setAttribute('role', 'option');
	const link = document.createElement('a');
	link.href = `/product/${encodeURIComponent(product.slug)}`;
	link.className = 'flex items-center gap-3 px-4 py-2 transition-colors hover:bg-slate-50 focus:bg-slate-50 focus:outline-none';
	if (product.image) {
		const image = document.createElement('img');
		image.src = product.image.src;
		image.alt = '';
		image.className = 'h-11 w-11 shrink-0 rounded bg-slate-100 object-contain';
		image.loading = 'lazy';
		link.append(image);
	}
	const details = document.createElement('span');
	details.className = 'min-w-0 flex-1';
	const name = document.createElement('span');
	name.className = 'block truncate text-sm font-semibold';
	name.textContent = product.name;
	details.append(name);
	if (product.price) {
		const price = document.createElement('span');
		price.className = 'mt-0.5 block text-xs text-slate-500';
		price.textContent = product.price;
		details.append(price);
	}
	link.append(details);
	item.append(link);
	return item;
}

function makeViewAll(query: string): HTMLLIElement {
	const item = document.createElement('li');
	item.setAttribute('role', 'option');
	const link = document.createElement('a');
	link.href = `/search?q=${encodeURIComponent(query)}`;
	link.className = 'block border-t border-slate-100 px-4 py-3 text-sm font-bold text-brand-blue hover:bg-slate-50 focus:bg-slate-50 focus:outline-none';
	link.textContent = `View all results for “${query}”`;
	item.append(link);
	return item;
}

document.querySelectorAll<HTMLFormElement>('[data-store-search]').forEach((form) => {
	const input = form.querySelector<HTMLInputElement>('input[name="q"]');
	const list = form.querySelector<HTMLUListElement>('[data-search-suggestions]');
	if (!input || !list) return;

	let debounceTimer = 0;
	const close = () => {
		setSuggestionsOpen(input, list, false);
	};

	input.addEventListener('input', () => {
		window.clearTimeout(debounceTimer);
		const query = input.value.trim();
		if (query.length < 2) {
			list.replaceChildren();
			close();
			return;
		}

		debounceTimer = window.setTimeout(async () => {
			try {
				const products = await loadSearchIndex();
				if (input.value.trim() !== query) return;
				const matches = searchProducts(products, query, 5);
				list.replaceChildren(...matches.map(makeSuggestion), makeViewAll(query));
				setSuggestionsOpen(input, list, true);
			} catch {
				list.replaceChildren();
				close();
			}
		}, 275);
	});

	input.addEventListener('keydown', (event) => {
		const options = Array.from(list.querySelectorAll<HTMLAnchorElement>('a'));
		if (event.key === 'Escape') {
			close();
			return;
		}
		if (event.key === 'ArrowDown' && options.length > 0) {
			event.preventDefault();
			options[0].focus();
		}
	});

	list.addEventListener('keydown', (event) => {
		const options = Array.from(list.querySelectorAll<HTMLAnchorElement>('a'));
		const focusedIndex = options.indexOf(document.activeElement as HTMLAnchorElement);
		if (event.key === 'Escape') {
			event.preventDefault();
			close();
			input.focus();
		} else if (event.key === 'ArrowDown' && focusedIndex < options.length - 1) {
			event.preventDefault();
			options[focusedIndex + 1].focus();
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			if (focusedIndex <= 0) {
				input.focus();
			}
			else options[focusedIndex - 1].focus();
		}
	});

	document.addEventListener('click', (event) => {
		if (!form.contains(event.target as Node)) close();
	});

	form.addEventListener('submit', (event) => {
		input.value = input.value.trim();
		if (!input.value) event.preventDefault();
	});
});

const searchPage = document.querySelector<HTMLElement>('[data-search-page]');
if (searchPage) {
	const heading = document.querySelector<HTMLElement>('[data-search-heading]');
	const summary = document.querySelector<HTMLElement>('[data-search-summary]');
	const status = searchPage.querySelector<HTMLElement>('[data-search-status]');
	const results = searchPage.querySelector<HTMLElement>('[data-search-results]');
	const query = new URLSearchParams(window.location.search).get('q')?.trim() ?? '';
	const searchInput = document.querySelector<HTMLInputElement>('[data-store-search] input[name="q"]');
	if (searchInput) searchInput.value = query;

	if (query) {
		if (heading) heading.textContent = 'Search results';
		if (summary) summary.textContent = `Showing products matching “${query}”.`;
		if (status) status.textContent = 'Searching products…';

		loadSearchIndex()
			.then((products) => {
				const matches = searchProducts(products, query);
				if (!results || !status) return;
				if (matches.length === 0) {
					status.textContent = `No products found for “${query}”. Try another term or browse all products.`;
					return;
				}
				status.textContent = `${matches.length} ${matches.length === 1 ? 'product' : 'products'} found.`;
				results.replaceChildren(...matches.map((product) => {
					const card = document.createElement('article');
					card.className = 'flex flex-col overflow-hidden rounded-lg bg-surface-container-low';
					const imageFrame = document.createElement('div');
					imageFrame.className = 'flex h-64 items-center justify-center bg-white p-5';
					if (product.image) {
						const image = document.createElement('img');
						image.src = product.image.src;
						image.alt = product.image.alt;
						image.className = 'h-full w-full object-contain';
						image.loading = 'lazy';
						imageFrame.append(image);
					} else {
						imageFrame.textContent = product.name;
					}
					const details = document.createElement('div');
					details.className = 'flex flex-grow flex-col p-6';
					const categories = document.createElement('p');
					categories.className = 'mb-2 text-xs font-semibold uppercase tracking-wide text-brand-blue';
					categories.textContent = product.categories.map((category) => category.name).join(' · ');
					const name = document.createElement('h2');
					name.className = 'mb-2 text-lg font-bold text-on-surface';
					name.textContent = product.name;
					const description = document.createElement('p');
					description.className = 'mb-5 flex-grow text-sm text-brand-text';
					description.textContent = product.description;
					const footer = document.createElement('div');
					footer.className = 'mt-auto flex items-center justify-between gap-3';
					const price = document.createElement('span');
					price.className = 'font-black text-brand-blue';
					price.textContent = product.price ?? 'See product';
					const link = document.createElement('a');
					link.href = `/product/${encodeURIComponent(product.slug)}`;
					link.className = 'rounded-full bg-brand-blue px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-brand-blue-container';
					link.textContent = 'View product';
					footer.append(price, link);
					details.append(categories, name, description, footer);
					card.append(imageFrame, details);
					return card;
				}));
			})
			.catch(() => {
				if (status) status.textContent = 'Product search is temporarily unavailable. Please try again later.';
			});
	}
}
