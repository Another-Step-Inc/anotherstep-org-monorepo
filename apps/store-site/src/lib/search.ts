/**
 * TODO
 * ----------
 * 1. Extract the query/matching/ranking logic into a shared
 *    module (for example src/lib/search.ts) rather than duplicating filter rules
 *    inside Header.astro and search.astro
 * 2. Decide upfront on matching behavior: exact substring vs. fuzzy matching (typos),
 *    and which fields are searchable (title, description, SKU/tags, category)
 * 3. Trim whitespace, ignore empty/whitespace-only submissions, and debounce live
 *    typing if hitting an endpoint
 * 4. Test mobile header spacing alongside the cart icon, and verify browser Back/Forward
 *    navigation from /search back to previous pages
 * 5. Structure src/lib/search.ts, wire up src/pages/search.astro, and add progressive enhancement
 *    to Header.astro step by step, explaining the architectural trade-offs at each stage.
 * 6. Standard Astro island/page routing patterns paired with URL search parameters (URLSearchParams)
 *    and seperation of concerns between UI components and search/query logic
 */

/** 
 * Step-by-Step Implementation Plan
Phase 1: Normalize Your Commerce Search Service (src/lib/commerce/search.ts)
1. Create a dedicated search function (e.g., searchProducts({ query, limit, page, sort })) in your commerce integration layer (alongside whatever you used in "Connect Store Commerce").
2. Map the raw API response into a consistent UI model (id, title, slug, price, image, inStock) so your Astro pages and components aren't tightly coupled to your headless provider's exact JSON schema.
3. Handle input sanitization inside this service: trim whitespace, enforce a minimum query length (e.g., 2 characters for live autocomplete), and return an empty result set immediately on blank queries without hitting the external API.
Phase 2: Build the Dedicated /search Page (src/pages/search.astro)
1. Ensure on-demand rendering: If your Astro config defaults to static output, add export const prerender = false; on search.astro so Astro.url.searchParams.get('q') runs dynamically per request.
2. Wire up your existing <form action="/search">: Add name="q" to the <input> inside Header.astro (right now in your screenshot, the <input> has type="text" and placeholder="Search Store..." but no name attribute—adding name="q" makes native form submission automatically navigate to /search?q=<term>).
3. Render states cleanly on search.astro:
• Empty query: Prompt the user to enter a search term or browse featured categories.
• Results found: Render your product grid (reusing the same product card component and add-to-cart wiring you built in "Wire up Astro cart").
• Zero results: Show "No products found for '<query>'" with a reset link or popular categories.
• API error: Catch commerce API failures gracefully so the page renders a friendly retry message instead of a 500 crash.
Phase 3: Add a Thin BFF Endpoint for Instant Search (src/pages/api/search.ts)
(Optional if you want live dropdown suggestions in the header)
1. Create a GET endpoint at /api/search?q=...&limit=5 that calls the exact same searchProducts() function from Phase 1.
2. Add short-lived caching headers (e.g., Cache-Control: public, s-maxage=30, stale-while-revalidate=60) so repeated identical queries don't exhaust your headless commerce API rate limits.
Phase 4: Upgrade Header.astro with Predictive Dropdown (Hybrid UX)
1. Keep the <form action="/search"> as the baseline so Enter always goes to /search?q=... and works without JS.
2. Mount a small interactive island (or progressive enhancement script) around the header search input that:
• Debounces typing by 250–300ms before fetching /api/search?q=...&limit=5.
• Uses AbortController to cancel in-flight requests if the user keeps typing (preventing stale results from overwriting newer ones).
• Displays top 4–5 matching products (thumbnail, title, price) plus a "View all results for '...'" link pointing to /search?q=....
• Closes on Escape or outside click. 

Immediate First Move Before writing any new files, the quickest concrete check in Header.astro is adding name="q" to that header <input> and verifying how your existing commerce client is structured.
*/