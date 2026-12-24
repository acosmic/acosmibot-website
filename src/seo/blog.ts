export const INTRO = {
  path: '/blog/meet-acosmibot',
  title: 'Meet Acosmibot, your Discord server’s new helper',
  description: 'Watch Acosmibot share your social links, send stream alerts, catch you up on chat and run games in your Discord server.',
  label: 'Introduction',
  date: '2026-12-21',
  uploadDate: '2026-12-20',
  image: '/images/blog/wave.jpg',
  video: 'K_dpWlrpqkg',
  duration: '1:26',
  short: 'nOJdjekAWHo',
};

export const DASHBOARD = {
  path: '/blog/server-dashboard',
  title: 'A guided setup for every server feature',
  description: 'Compare the old and new Acosmibot dashboards. See how to change message XP, review level rewards and check which games and Twitch alerts are on.',
  label: 'Product update',
  date: '2026-12-21',
  uploadDate: '2026-12-21',
  image: '/images/blog/dashboard.jpg',
  video: 'sdXOXgGQeAg',
  duration: '1:19',
};

export const GAME_NIGHT = {
  path: '/blog/discord-ai-polls',
  title: 'Turn a Discord conversation into a poll',
  description: 'See how Acosmibot picks out the choices from recent chat, drafts a poll for your approval and sets a weekly reminder. Explore all 23 AI tools.',
  label: 'AI in Discord',
  date: '2026-12-22',
  uploadDate: '2026-12-22',
  image: '/images/blog/tool-map-23.png',
  video: '/videos/chat-to-poll.mp4',
  duration: '0:49',
};

export const CHRISTMAS = {
  path: '/blog/christmas-server-icon',
  title: 'How Acosmibot got a Santa hat for Christmas',
  description: 'At 5:44 someone suggested a Santa hat. By 5:46 it was our Discord server icon. Here’s the message that made it happen and how to try it on your server.',
  label: 'AI in Discord',
  date: '2026-12-23',
  uploadDate: '2026-12-23',
  image: '/images/blog/christmas.jpg',
  video: '-ONKDOUH2sM',
  duration: '0:32',
};

export const POSTS = [CHRISTMAS, GAME_NIGHT, INTRO, DASHBOARD];
export type Post = typeof POSTS[number];
export const BLOG_PATHS = ['/blog', ...POSTS.map(post => post.path)];
