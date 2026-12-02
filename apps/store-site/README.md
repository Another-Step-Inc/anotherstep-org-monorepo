# Astro Starter Kit: Minimal

```sh
npm create astro@latest -- --template minimal
```

> 🧑‍🚀 **Seasoned astronaut?** Delete this file. Have fun!

## 🚀 Project Structure

Inside of your Astro project, you'll see the following folders and files:

```text
/
├── public/
├── src/
│   └── pages/
│       └── index.astro
└── package.json
```

Astro looks for `.astro` or `.md` files in the `src/pages/` directory. Each page is exposed as a route based on its file name.

There's nothing special about `src/components/`, but that's where we like to put any Astro/React/Vue/Svelte/Preact components.

Any static assets, like images, can be placed in the `public/` directory.

## 🧞 Commands

All commands are run from the root of the project, from a terminal:

| Command                   | Action                                           |
| :------------------------ | :----------------------------------------------- |
| `npm install`             | Installs dependencies                            |
| `npm run dev`             | Starts local dev server at `localhost:4321`      |
| `npm run build`           | Build your production site to `./dist/`          |
| `npm run preview`         | Preview your build locally, before deploying     |
| `npm run astro ...`       | Run CLI commands like `astro add`, `astro check` |
| `npm run astro -- --help` | Get help using the Astro CLI                     |

## 👀 Want to learn more?

Feel free to check [our documentation](https://docs.astro.build) or jump into our [Discord server](https://astro.build/chat).

## WooCommerce cart and checkout

The Astro cart and checkout use WooCommerce’s Store API for cart updates, shipping, order creation, and payment processing without sending customers to the WordPress storefront. Set `PUBLIC_WORDPRESS_STORE_URL` to a browser-reachable WordPress URL using the same site as the storefront so WooCommerce session cookies reach the Store API (the local WordPress stack uses `http://192.168.216.129:8050`; access the storefront as `http://192.168.216.129:4322`). The active WordPress theme allows credentialed Store API requests from known local storefront origins and exposes the `Nonce` response header; set `ASTRO_STORE_SITE_ORIGIN` in the WordPress environment for a deployed storefront origin. Configure an enabled WooCommerce payment gateway that supports the Store API. Gateways that require client-side payment tokens may need their provider-specific UI integrated into the Astro checkout before they can accept payments.
