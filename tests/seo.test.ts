import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  buildStructuredData,
  DOC_ROUTES,
  FEATURE_LANDINGS,
  getSeoMeta,
  INDEXABLE_PUBLIC_PATHS,
  SITE_ORIGIN,
  HOME_TAGLINE,
} from '../src/seo/publicRoutes.ts';

test('every public route has unique indexable metadata and a canonical URL', () => {
  const metadata = INDEXABLE_PUBLIC_PATHS.map(pathname => getSeoMeta(pathname));

  assert.equal(new Set(metadata.map(meta => meta.title)).size, metadata.length);
  assert.equal(new Set(metadata.map(meta => meta.canonicalPath)).size, metadata.length);
  for (const meta of metadata) {
    assert.equal(meta.indexable, true);
    assert.ok(meta.title.includes('Acosmibot'));
    assert.ok(meta.description.length >= 90);
    assert.ok(`${SITE_ORIGIN}${meta.canonicalPath}`.startsWith('https://acosmibot.com/'));
  }
});

test('homepage keeps its search title while using the cosmic social tagline', () => {
  const homepage = getSeoMeta('/');
  assert.match(homepage.title, /AI.*Discord/i);
  assert.equal(homepage.socialTitle, HOME_TAGLINE);
});

test('documentation manifest and source views stay in sync', () => {
  const testDir = fileURLToPath(new URL('.', import.meta.url));
  for (const [slug] of DOC_ROUTES) {
    const viewPath = `${testDir}../public/docs/views/${slug}-view.html`;
    assert.ok(
      existsSync(viewPath),
      `missing documentation view for ${slug}`,
    );
    const html = readFileSync(viewPath, 'utf8');
    assert.doesNotMatch(html, /href="\/(?:server|privacy|terms)"/, `legacy internal link in ${slug}`);
  }
});

test('documentation reflects current commercial and product contracts', () => {
  const testDir = fileURLToPath(new URL('.', import.meta.url));
  const readDoc = (slug: string) => readFileSync(`${testDir}../public/docs/views/${slug}-view.html`, 'utf8');

  const plans = readDoc('subscription-plans');
  assert.match(plans, /50% off the first month/i);
  assert.match(plans, /Limited time only/i);
  assert.doesNotMatch(plans, /December 31, 2026/i);
  const emoteRow = plans.match(/<tr><td>Custom server-emote awareness and creation<\/td>(.*?)<\/tr>/s);
  assert.ok(emoteRow);
  assert.deepEqual(Array.from(emoteRow[1].matchAll(/<td[^>]*>(.*?)<\/td>/g), cell => cell[1]),
    ['Not included', 'Included', 'Included', 'Included']);
  for (const doc of [plans, readDoc('ai')]) {
    assert.match(doc, /one image with up to five reference pictures, or two images with six or more/i);
    assert.match(doc, /unchanged uses zero images/i);
  }
  assert.match(readDoc('introduction'), /Plus, Pro, and Max[^.]*custom emotes/);
  assert.match(FEATURE_LANDINGS['ai-discord-bot'].availability, /Plus, Pro, and Max include custom server emotes/);
  assert.match(plans, /Basic AI chat.*10\/day.*200\/month.*30\/day.*600\/month/is);
  assert.match(plans, /Fresh channel summaries.*3\/month.*10\/month.*100\/month.*300\/month/is);
  assert.match(plans, /AI web searches.*10\/month.*30\/month.*200\/month.*500\/month/is);
  assert.match(plans, /Web image searches.*10\/month.*30\/month.*50\/month.*100\/month/is);
  assert.match(plans, /Medium AI image generation.*3\/month.*10\/month.*50\/month.*100\/month/is);
  assert.match(plans, /AI vision analyses.*10\/month.*30\/month.*100\/month.*200\/month/is);
  assert.doesNotMatch(plans, /\/ai clip/i);

  const credits = readDoc('ai-credits');
  assert.match(credits, /Fuel Cell 25K/);
  assert.match(credits, /350/);
  assert.match(credits, /set aside before it starts/i);
  assert.match(credits, /separate from Acosmicoins/i);
  assert.match(credits, /Server Boost Log/i);

  const stats = readDoc('stats');
  assert.match(stats, /reactions_received/);
  assert.match(stats, /August 9, 2026/);
  assert.match(stats, /most_loved/);

  const commands = readDoc('commands');
  assert.match(commands, /heist reset/);
  assert.match(commands, /ai credits/);
  assert.match(commands, /ai summary/);
  assert.match(commands, /<code>\/ai personality<\/code>/);
  assert.doesNotMatch(commands, /ai style|Personality Shop/);
  assert.match(commands, /ai-admin emote[^]*?custom server emote on Plus, Pro, or Max\./);
  assert.match(commands, /confirmation for 350 AI Credits/);
  assert.doesNotMatch(commands, /350-Acosmicoin/i);
  assert.doesNotMatch(commands, /ai memory &lt;add/);

  const ai = readDoc('ai');
  assert.doesNotMatch(ai, /Admins can configure a server-wide daily interaction cap/i);
  assert.doesNotMatch(ai, /GPT-4o|DALL-E|GPT-4 Vision/i);
  assert.match(ai, /World of Warcraft/i);
  assert.match(ai, /same visual character card/i);
  assert.match(ai, /Channel Summaries/i);
  assert.match(ai, /Web Image Search/i);
  assert.match(ai, /base server-role flags/i);

  const wow = readDoc('wow');
  assert.match(wow, /\/wow profile/);
  assert.match(wow, /Classic Anniversary/);
  assert.match(wow, /full-body character card/i);
  assert.match(wow, /partial/i);

  assert.match(commands, /\/wow profile/);
});

test('feature landing routes expose substantial, interlinked product detail', () => {
  for (const feature of Object.values(FEATURE_LANDINGS)) {
    assert.ok(feature.capabilities.length >= 6);
    assert.ok(feature.steps.length >= 4);
    assert.ok(feature.related.length >= 3);
    assert.ok(INDEXABLE_PUBLIC_PATHS.includes(`/features/${feature.slug}`));
    assert.ok(INDEXABLE_PUBLIC_PATHS.includes(feature.documentationPath));
  }
});

test('unknown and private routes are noindex and omit public structured data', () => {
  const meta = getSeoMeta('/server/123/private-settings');
  assert.equal(meta.indexable, false);
  assert.equal(meta.kind, 'app');

  const aiMeta = getSeoMeta('/features/ai-discord-bot');
  const data = buildStructuredData(aiMeta);
  assert.equal(data['@context'], 'https://schema.org');
  assert.ok(data['@graph'].some(item => item['@type'] === 'SoftwareApplication'));
  assert.ok(data['@graph'].some(item => item['@type'] === 'BreadcrumbList'));
});

test('the blog lists only released articles and connects their videos to the canonical pages', () => {
  const blog = buildStructuredData(getSeoMeta('/blog'))['@graph'].find(entry => entry['@type'] === 'Blog');
  const posts = INDEXABLE_PUBLIC_PATHS.filter(path => path.startsWith('/blog/'));
  assert.deepEqual(posts, ['/blog/christmas-server-icon', '/blog/discord-ai-polls', '/blog/meet-acosmibot', '/blog/server-dashboard']);
  const ids = new Set<string>();
  for (const path of posts) {
    const meta = getSeoMeta(path);
    assert.equal(meta.kind, 'article');
    assert.ok(existsSync(fileURLToPath(new URL('../public' + meta.image, import.meta.url))));
    const article = buildStructuredData(meta)['@graph'].find(entry => entry['@type'] === 'BlogPosting');
    const video = article?.video as Record<string, string>;
    assert.equal(article?.url, SITE_ORIGIN + path);
    assert.ok(JSON.stringify(blog?.blogPost).includes(article?.['@id'] as string));
    assert.match(video.duration, /^PT\d+M\d+S$/);
    if (path === '/blog/discord-ai-polls') {
      assert.equal(video.contentUrl, SITE_ORIGIN + '/videos/chat-to-poll.mp4');
      assert.ok(existsSync(fileURLToPath(new URL('../public/videos/chat-to-poll.mp4', import.meta.url))));
      assert.equal(video.duration, 'PT0M49S');
    } else assert.match(video.embedUrl, /^https:\/\/www\.youtube-nocookie\.com\/embed\/[\w-]{11}$/);
    assert.equal(video.thumbnailUrl, SITE_ORIGIN + meta.image);
    ids.add(video.embedUrl ?? video.contentUrl);
  }
  assert.equal(ids.size, posts.length);
  assert.equal(getSeoMeta('/blog/missing').indexable, false);
});
