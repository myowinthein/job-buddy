import { defineConfig } from 'wxt';
import { transformWxtBackground } from './src/devtools/wxtBackgroundTransform';

// See https://wxt.dev/api/config.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  // Use one loopback address for Chrome and the dev server. Resolving localhost
  // to IPv6 alone can leave Chrome's IPv4 connection refused. Keep this separate
  // from Next.js projects that use port 3000.
  dev: {
    reloadCommand: false,
    server: { host: '127.0.0.1', origin: 'http://127.0.0.1', port: 5173, strictPort: true },
  },
  vite: ({ mode }) => ({
    plugins: [
      {
        name: 'job-buddy-dev-branding',
        // Select the favicon in emitted HTML, before any page scripts load.
        transformIndexHtml: {
          order: 'pre',
          handler: (html) =>
            mode === 'development'
              ? html.replaceAll('href="/icon.svg"', 'href="/icon-dev.svg"')
              : html,
        },
      },
      {
        name: 'job-buddy-dev-background',
        enforce: 'pre',
        transform: transformWxtBackground,
      },
    ],
  }),
  manifest: ({ mode }) => ({
    name: 'Job Buddy: Autofill Job Applications',
    description: 'Fill job application forms with AI assistance using your saved profile.',
    permissions: ['storage', 'identity', 'activeTab', 'webNavigation', 'scripting', 'alarms'],
    host_permissions: [
      'https://generativelanguage.googleapis.com/*',
      'https://www.googleapis.com/*',
      'https://oauth2.googleapis.com/*',
    ],
    // Amber icon set for the dev build, so chrome://extensions and the
    // toolbar icon are distinguishable from a Chrome Web Store install at a
    // glance — not just the in-app logo. Omitted for production so WXT's
    // normal public/icon/*.png auto-discovery applies unchanged.
    ...(mode === 'development'
      ? {
          icons: {
            16: 'icon-dev/16.png',
            32: 'icon-dev/32.png',
            48: 'icon-dev/48.png',
            96: 'icon-dev/96.png',
            128: 'icon-dev/128.png',
          },
        }
      : {}),
  }),
});
