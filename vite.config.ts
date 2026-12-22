import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BlogContent } from './src/pages/blog/BlogContent';
import { BLOG_PATHS } from './src/seo/blog';
import { defineConfig, transformWithEsbuild } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
  buildStructuredData,
  socialImage,
  DOC_ROUTES,
  DISCORD_INVITE_URL,
  FEATURE_LANDINGS,
  getSeoMeta,
  HOME_TAGLINE,
  INDEXABLE_PUBLIC_PATHS,
  SITE_ORIGIN,
} from './src/seo/publicRoutes';

const escapeHtml = (value: string) => value
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#039;');

const buildEnvironment = process.env.ACOSMIBOT_ENVIRONMENT?.trim().toLowerCase();
const isolatedBuild = buildEnvironment === 'test' || buildEnvironment === 'staging';
// Container-only revision namespace also invalidates cached failed lazy imports.
// Production Azure builds do not set this variable and retain Vite defaults.
const assetRevision = process.env.ACOSMIBOT_ASSET_REVISION;
if (assetRevision && !/^(?:[a-f0-9]{40}|unknown)$/.test(assetRevision)) {
  throw new Error('Invalid container asset revision');
}
const apiProxyTarget = process.env.API_BASE_URL?.trim()
  || process.env.VITE_API_BASE_URL?.trim()
  || (buildEnvironment === 'test' || buildEnvironment === 'staging'
    ? 'http://127.0.0.1:5000'
    : 'https://api.acosmibot.com');

const publicNav = `
  <nav aria-label="Primary navigation">
    <a href="/">Acosmibot</a>
    <a href="/features/ai-discord-bot">AI Discord Bot</a>
    <a href="/features/discord-leveling-bot">Leveling</a>
    <a href="/features/discord-economy-bot">Economy</a>
    <a href="/features/discord-games-bot">Games</a>
    <a href="/docs/introduction">Documentation</a>
    <a href="/pricing">Pricing</a>
    <a href="/blog">Blog</a>
  </nav>`;

const publicFooter = `
  <footer>
    <nav aria-label="Utility navigation">
      <a href="/status">Status</a>
    </nav>
  </footer>`;

const linkList = (links: Array<{ href: string; label: string }>) => `
  <ul class="seo-prerender__links">
    ${links.map(link => `<li><a href="${escapeHtml(link.href)}">${escapeHtml(link.label)}</a></li>`).join('\n')}
  </ul>`;

const renderHomeBody = () => `
  <div class="seo-prerender seo-prerender--home">
    ${publicNav}
    <main>
      <h1>${escapeHtml(HOME_TAGLINE)}</h1>
      <p>Acosmibot brings agentic AI, leveling, economy, games, rank cards, stream alerts, moderation, reaction roles, giveaways, and utilities into one connected Discord community system.</p>
      <h2>Explore Acosmibot's core Discord bot features</h2>
      ${linkList(Object.values(FEATURE_LANDINGS).map(feature => ({ href: `/features/${feature.slug}`, label: feature.title })))}
      ${Object.values(FEATURE_LANDINGS).map(feature => `
        <section>
          <h2><a href="/features/${feature.slug}">${escapeHtml(feature.title)}</a></h2>
          <p>${escapeHtml(feature.description)}</p>
          <ul>${feature.highlights.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
        </section>`).join('\n')}
      <h2>Set up every system</h2>
      ${linkList(DOC_ROUTES.map(([slug, label]) => ({ href: `/docs/${slug}`, label })))}
    </main>
    ${publicFooter}
  </div>`;

const renderFeatureBody = (slug: string) => {
  const feature = FEATURE_LANDINGS[slug];
  return `
    <div class="seo-prerender seo-prerender--feature">
      ${publicNav}
      <main>
        <p>${escapeHtml(feature.kicker)}</p>
        <h1>${escapeHtml(feature.title)}</h1>
        <p>${escapeHtml(feature.description)}</p>
        <p>${escapeHtml(feature.promise)}</p>
        <p><a href="${feature.documentationPath}">Read the ${escapeHtml(feature.kicker.toLowerCase())} documentation</a></p>
        <h2>What Acosmibot includes</h2>
        <ol>${feature.capabilities.map(capability => `<li><h3>${escapeHtml(capability.title)}</h3><p>${escapeHtml(capability.description)}</p></li>`).join('\n')}</ol>
        <h2>How it works in Discord</h2>
        <ol>${feature.steps.map(step => `<li><h3>${escapeHtml(step.title)}</h3><p>${escapeHtml(step.description)}</p></li>`).join('\n')}</ol>
        <h2>Related Acosmibot systems</h2>
        ${linkList(feature.related.map(link => ({ href: link.path, label: link.label })))}
      </main>
      ${publicFooter}
    </div>`;
};

const renderDocsBody = (slug: string) => {
  const viewPath = path.resolve(__dirname, `public/docs/views/${slug}-view.html`);
  const article = readFileSync(viewPath, 'utf8');
  const label = DOC_ROUTES.find(([itemSlug]) => itemSlug === slug)?.[1] ?? 'Acosmibot Documentation';
  return `
    <div class="seo-prerender seo-prerender--docs">
      ${publicNav}
      <main>
        <p>Documentation / ${escapeHtml(label)}</p>
        <aside aria-label="Documentation topics">
          ${linkList(DOC_ROUTES.map(([itemSlug, itemLabel]) => ({ href: `/docs/${itemSlug}`, label: itemLabel })))}
        </aside>
        <article>${article}</article>
      </main>
      ${publicFooter}
    </div>`;
};

const renderSimpleBody = (pathname: string) => {
  const meta = getSeoMeta(pathname);
  const copy = pathname === '/pricing'
    ? 'Compare the Free, Plus, Pro, and Max Acosmibot plans for Discord AI, leveling, economy, games, streaming alerts, and community tools.'
    : pathname === '/status'
      ? 'Review current Acosmibot website, API, Discord bot, and database health with independent monitoring and a public incident record.'
    : meta.description;
  return `
    <div class="seo-prerender seo-prerender--simple">
      ${publicNav}
      <main><h1>${escapeHtml(meta.title.split('|')[0].trim())}</h1><p>${escapeHtml(copy)}</p></main>
      ${publicFooter}
    </div>`;
};

const applyHead = (source: string, pathname: string, indexable = true) => {
  const meta = getSeoMeta(pathname);
  const canonical = `${SITE_ORIGIN}${meta.canonicalPath}`;
  const robots = indexable ? 'index, follow, max-image-preview:large' : 'noindex, nofollow';
  const socialTitle = meta.socialTitle ?? meta.title;
  const replaceMeta = (html: string, selector: string, value: string) => html.replace(
    new RegExp(`(<meta\\s+${selector}\\s+content=")[^"]*("\\s*\\/?>)`, 'i'),
    `$1${escapeHtml(value)}$2`,
  );

  let html = source
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(meta.title)}</title>`)
    .replace(/<link\s+rel="canonical"[^>]*>/i, indexable ? `<link rel="canonical" href="${canonical}" />` : '')
    .replace(/<script id="acosmibot-structured-data"[\s\S]*?<\/script>/i, '');
  html = replaceMeta(html, 'name="description"', meta.description);
  html = replaceMeta(html, 'name="robots"', robots);
  const image = socialImage(meta);
  html = replaceMeta(html, 'property="og:type"', meta.kind === 'article' ? 'article' : 'website');
  html = replaceMeta(html, 'property="og:image"', image.url);
  html = replaceMeta(html, 'property="og:image:width"', image.width);
  html = replaceMeta(html, 'property="og:image:height"', image.height);
  html = replaceMeta(html, 'property="og:image:alt"', image.alt);
  html = replaceMeta(html, 'name="twitter:image"', image.url);
  html = replaceMeta(html, 'property="og:title"', socialTitle);
  html = replaceMeta(html, 'property="og:description"', meta.description);
  html = replaceMeta(html, 'property="og:url"', indexable ? canonical : SITE_ORIGIN);
  html = replaceMeta(html, 'name="twitter:title"', socialTitle);
  html = replaceMeta(html, 'name="twitter:description"', meta.description);

  if (indexable) {
    const structuredData = JSON.stringify(buildStructuredData(meta)).replaceAll('<', '\\u003c');
    html = html.replace('</head>', `    <script id="acosmibot-structured-data" type="application/ld+json">${structuredData}</script>\n  </head>`);
  }
  return html;
};

// The first-paint UI must not wait on any of the resources it monitors.
// Keep build-time public content outside the React mount until a route commits.
const pageLoadShell = (): Plugin => ({
  name: 'acosmibot-page-load-shell',
  async transformIndexHtml(html, context) {
    if (context.filename !== path.resolve(__dirname, 'index.html')) return html;
    const file = path.resolve(__dirname, 'src/lib/pageLoad.ts');
    const source = readFileSync(file, 'utf8') + '\nwindow.pageLoad = installPageLoad();';
    const { code } = await transformWithEsbuild(source, file, { format: 'iife', minify: true, target: 'es2020' });
    const css = ['page-load', 'seo-prerender']
      .map(name => readFileSync(path.resolve(__dirname, 'src/styles/' + name + '.css'), 'utf8')).join('\n');
    return html.replace('<!-- page-load-style -->', () => `<style>${css}</style>`)
      .replace('<!-- page-load-script -->', () => `<script>${code}</script>`)
      // Fetch the main style immediately, without blocking the static shell.
      .replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/g, (_, href) =>
        `<link rel="preload" as="style" crossorigin href="${href}">\n` +
        `<link rel="stylesheet" crossorigin href="${href}" data-app-style media="print" onload="this.media='all'">\n` +
        `<noscript><link rel="stylesheet" crossorigin href="${href}"></noscript>`);
  },
});

const injectRoot = (source: string, body: string) => source.replace(
  '<!-- initial-content -->',
  () => `<div id="initial-page">${body}</div>`,
);

const seoStaticPages = (): Plugin => ({
  name: 'acosmibot-seo-static-pages',
  apply: 'build',
  closeBundle() {
    const outputDir = path.resolve(__dirname, 'dist');
    const shell = readFileSync(path.join(outputDir, 'index.html'), 'utf8');

    for (const pathname of INDEXABLE_PUBLIC_PATHS) {
      const featureSlug = pathname.match(/^\/features\/([^/]+)$/)?.[1];
      const docsSlug = pathname.match(/^\/docs\/([^/]+)$/)?.[1];
      const body = BLOG_PATHS.includes(pathname)
        ? `<div class="seo-prerender">${publicNav}${renderToStaticMarkup(createElement(BlogContent, { path: pathname, invite: isolatedBuild ? null : DISCORD_INVITE_URL }))}${publicFooter}</div>`
        : pathname === '/'
        ? renderHomeBody()
        : featureSlug
          ? renderFeatureBody(featureSlug)
          : docsSlug
            ? renderDocsBody(docsSlug)
            : renderSimpleBody(pathname);
      const html = injectRoot(applyHead(shell, pathname, !isolatedBuild), body);
      const destination = pathname === '/'
        ? path.join(outputDir, 'index.html')
        : path.join(outputDir, pathname.slice(1), 'index.html');
      mkdirSync(path.dirname(destination), { recursive: true });
      writeFileSync(destination, html);
    }

    const appShell = applyHead(shell, '/dashboard', false);
    writeFileSync(path.join(outputDir, 'app-shell.html'), appShell);

    const notFoundBody = `
      <div class="seo-prerender seo-prerender--not-found">
        ${publicNav}
        <main><h1>Page not found</h1><p>This Acosmibot route does not exist. Return to the <a href="/">Acosmibot homepage</a> or browse the <a href="/docs/introduction">documentation</a>.</p></main>
        ${publicFooter}
      </div>`;
    const notFound = injectRoot(applyHead(shell, '/not-found', false), notFoundBody)
      .replaceAll('Acosmibot Dashboard', 'Page Not Found | Acosmibot')
      .replaceAll(
        'Secure Acosmibot account and Discord server configuration.',
        'This Acosmibot route does not exist. Return to the homepage or browse the documentation.',
      );
    writeFileSync(path.join(outputDir, '404.html'), notFound);

    const sitemapPaths = isolatedBuild ? [] : INDEXABLE_PUBLIC_PATHS;
    const sitemap = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...sitemapPaths.map(pathname => `  <url><loc>${SITE_ORIGIN}${pathname}</loc></url>`),
      '</urlset>',
      '',
    ].join('\n');
    writeFileSync(path.join(outputDir, 'sitemap.xml'), sitemap);
    if (isolatedBuild) writeFileSync(path.join(outputDir, 'robots.txt'), 'User-agent: *\nDisallow: /\n');

    // Azure Static Web Apps does not resolve extensionless SPA URLs to nested
    // index.html files consistently. Emit exact public rewrites from the same
    // manifest that creates the pages and sitemap, keeping all three in sync.
    const configPath = path.join(outputDir, 'staticwebapp.config.json');
    const staticWebAppConfig = JSON.parse(readFileSync(configPath, 'utf8')) as {
      routes: Array<Record<string, unknown>>;
    };
    const redirects = staticWebAppConfig.routes.filter(route => 'redirect' in route);
    const appRoutes = staticWebAppConfig.routes.filter(route => !('redirect' in route));
    const publicRewrites = INDEXABLE_PUBLIC_PATHS
      .filter(pathname => pathname !== '/')
      .map(pathname => ({ route: pathname, rewrite: `${pathname}/index.html` }));
    staticWebAppConfig.routes = [...redirects, ...publicRewrites, ...appRoutes];
    writeFileSync(configPath, `${JSON.stringify(staticWebAppConfig, null, 2)}\n`);

    if (isolatedBuild) {
      const runtimeConfig = {
        environment: buildEnvironment,
        ...(process.env.API_BASE_URL ? { apiBaseUrl: process.env.API_BASE_URL } : {}),
        ...(process.env.SITE_ORIGIN ? { siteOrigin: process.env.SITE_ORIGIN } : {}),
        ...(process.env.ORIGIN_BASE_URL ? { originBaseUrl: process.env.ORIGIN_BASE_URL } : {}),
        inviteUrl: null,
        paymentUrl: null,
        analyticsMeasurementId: null,
        analyticsManualPageViewsReady: false,
        ...(process.env.STATUS_URL ? { statusUrl: process.env.STATUS_URL } : {}),
        ...(process.env.RENDER_CARD_URL ? { renderCardUrl: process.env.RENDER_CARD_URL } : {}),
        ...(process.env.CDN_BASE_URL ? { cdnBaseUrl: process.env.CDN_BASE_URL } : {}),
      };
      const configJsPath = path.join(outputDir, 'scripts/config.js');
      writeFileSync(
        configJsPath,
        `window.AppConfig = Object.assign(${JSON.stringify(runtimeConfig)}, window.__ACOSMIBOT_RUNTIME_CONFIG__ || {});\n`,
      );
    }
  },
});

// Event Horizon compares this with the API's /config engineHash (SHA-256 of the
// engine file the server verifies with) before offering ranked flights.
const eventHorizonEngineHash = createHash('sha256')
  .update(readFileSync(path.resolve(__dirname, 'src/activities/event-horizon/sim.mjs')))
  .digest('hex');

export default defineConfig({
  plugins: [react(), pageLoadShell(), seoStaticPages()],
  define: { __EH_ENGINE_HASH__: JSON.stringify(eventHorizonEngineHash) },
  base: '/',
  server: {
    proxy: {
      '/api': {
        target: apiProxyTarget,
        changeOrigin: true,
        secure: true,
      },
      '/auth': {
        target: apiProxyTarget,
        changeOrigin: true,
        secure: true,
      },
      // Local stand-in for the Activity's /discord-cdn URL mapping (avatars, emoji).
      '/discord-cdn': {
        target: 'https://cdn.discordapp.com',
        changeOrigin: true,
        secure: true,
        rewrite: (path: string) => path.replace(/^\/discord-cdn/, ''),
      },
    },
  },
  build: {
    outDir: 'dist',
    // Event Horizon's display font is inlined: the Activity gateway serves only JS/CSS/images.
    assetsInlineLimit: (filePath: string) => (filePath.includes('@fontsource/chakra-petch') ? true : undefined),
    rollupOptions: {
      output: {
        // Keep Lucide's tree-shaken icon modules together, including Play.
        manualChunks(id) {
          if (id.includes('/node_modules/lucide-react/')) return 'icons';
        },
        ...(assetRevision ? {
          entryFileNames: `assets/test-${assetRevision}-[name]-[hash].js`,
          chunkFileNames: `assets/test-${assetRevision}-[name]-[hash].js`,
          assetFileNames: `assets/test-${assetRevision}-[name]-[hash][extname]`,
        } : {}),
      },
      input: {
        main: path.resolve(__dirname, 'index.html'),
        'event-horizon': path.resolve(__dirname, 'activities/event-horizon/index.html'),
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
    // Event Horizon registers renderer extensions on the pixi.js module; a
    // second nested copy (from a plugin package) would silently split them.
    dedupe: ['pixi.js'],
  },
});
