import { attributedInvite } from '../../lib/acquisition';
import React from 'react';
import { ArrowRight, ArrowUpRight, ChevronLeft, Play } from 'lucide-react';
import { GameNight } from './ToolMap';
import { CHRISTMAS, GAME_NIGHT, DASHBOARD, INTRO, POSTS, type Post } from '../../seo/blog';

function Video({ post }: { post: Post }) {
  const [playing, setPlaying] = React.useState(false);
  return (
    <div className="poster">
      {playing ? (
        <iframe
          title={post.title}
          src={`https://www.youtube-nocookie.com/embed/${post.video}?autoplay=1&playsinline=1`}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
      ) : (
        <>
          <img src={post === CHRISTMAS ? '/images/blog/christmas-short.jpg' : post.image} alt="" width="1280" height="720" />
          <a
            className="launch"
            href={`https://youtu.be/${post.video}`}
            aria-label={`Play ${post.title} (${post.duration})`}
            onClick={event => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              setPlaying(true);
            }}
          >
            <span><Play fill="currentColor" size={20} /></span>
            <b>Watch video</b><time dateTime={`PT${post.duration.replace(':', 'M')}S`}>{post.duration}</time>
          </a>
        </>
      )}
    </div>
  );
}

function Byline({ post }: { post: Post }) {
  const date = new Date(post.date).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  });
  return <div className="meta"><span>{post.label}</span><time dateTime={post.date}>{date}</time></div>;
}

function Guides() {
  return (
    <section className="videos" aria-labelledby="guides">
      <div className="sectionhead">
        <h2 id="guides">Setup guides</h2>
        <a href="/docs/introduction">Browse docs <ArrowRight size={18} /></a>
      </div>
      <div className="cards">
        <a className="guide" href="/docs/custom-commands">
          <div className="tile commands" aria-hidden="true">
            <div className="inputDemo"><i>!</i><span>gamenight</span><i>✓</i></div>
          </div>
          <h3>Custom commands <ArrowUpRight /></h3>
          <p>Give members a shortcut to a link or an answer they ask for often.</p>
        </a>
        <a className="guide" href="/docs/twitch">
          <div className="tile twitch" aria-hidden="true">
            <div className="screen"><img loading="lazy" src="/images/blog/stream.webp" alt="" /><b>LIVE</b><span /></div>
          </div>
          <h3>Twitch alerts <ArrowUpRight /></h3>
          <p>Choose who to follow, where to post and which role to ping.</p>
        </a>
        <a className="guide" href="/docs/ai">
          <div className="tile ai" aria-hidden="true">
            <div className="stickers">
              {['acofreeze', 'acowave', 'acohappy'].map(id =>
                <img key={id} loading="lazy" src={`/images/blog/${id}.png`} alt="" />
              )}
            </div>
          </div>
          <h3>AI emotes <ArrowUpRight /></h3>
          <p>Turn an idea or a picture into an emote your server can use.</p>
        </a>
      </div>
    </section>
  );
}

function BlogIndex() {
  return (
    <>
      <div className="mast">
        <h1>Acosmibot <span>Blog</span></h1>
        <div className="orbit" aria-hidden="true"><i /><i /><i /></div>
      </div>
      <article className="lead">
        <div className="leadcopy">
          <Byline post={CHRISTMAS} />
          <h2><a href={CHRISTMAS.path}>{CHRISTMAS.title}</a></h2>
          <p>{CHRISTMAS.description}</p>
          <a className="primary" href={CHRISTMAS.path}>Watch the Short <ArrowRight size={19} /></a>
        </div>
        <a href={CHRISTMAS.path}><img className="map-cover" width="2560" height="1440" src={CHRISTMAS.image} alt="Acosmibot wearing a red Santa hat" /></a>
      </article>

      <article className="lead">
        <div className="leadcopy">
          <Byline post={GAME_NIGHT} />
          <h2><a href={GAME_NIGHT.path}>{GAME_NIGHT.title}</a></h2>
          <p>{GAME_NIGHT.description}</p>
          <a className="primary" href={GAME_NIGHT.path}>Watch the demo <ArrowRight size={19} /></a>
        </div>
        <a href={GAME_NIGHT.path}><img className="map-cover" width="2560" height="1440" src={GAME_NIGHT.image} alt="Explore Acosmibot’s AI tool map" /></a>
      </article>
      <article className="lead">
        <div className="leadcopy">
          <Byline post={INTRO} />
          <h2><a href={INTRO.path}>{INTRO.title}</a></h2>
          <p>What can one bot do for your Discord server? Let Acosmibot show you around in under 90 seconds.</p>
          <a className="primary" href={INTRO.path}>Read the post <ArrowRight size={19} /></a>
        </div>
        <Video post={INTRO} />
      </article>
      <article className="update">
        <a href={DASHBOARD.path}>
          <img src={DASHBOARD.image} width="320" height="180" alt="" />
          <div>
            <Byline post={DASHBOARD} />
            <h2>{DASHBOARD.title}</h2>
            <p>See Leveling before and after the redesign, then change one XP setting without touching your role rewards.</p>
          </div>
          <ArrowRight size={26} />
        </a>
      </article>
      <Guides />
    </>
  );
}

function Meet({ invite }: { invite: string | null }) {
  return (
    <>
      <h2>Give people a reason to turn pings back on</h2>
      <p>Someone wants your Twitch link. Someone else wants to know the second you go live. Your third regular loves the chat and would happily never get a stream ping again.</p>
      <p>In the video, T-04D types <code>!socials</code> and Acosmibot replies with the creator’s links. Members who want updates tap a bell to get the <strong>Creator Alerts</strong> role. Acosmibot can then mention just that role when a stream starts or a new video goes up.</p>
      <p>You choose what to share. Your members choose whether to hear about it. Try it with <a href="/docs/reaction-roles">Reaction Roles</a> and <a href="/docs/twitch">Twitch alerts</a>.</p>
      <h2>Catch up on 74 messages</h2>
      <p>You stepped away for an hour and the whole server made plans. Use <code>/ai summary</code> for a recap, or ask Acosmibot to focus on what everyone decided. You can also ask how to set up a feature right there in Discord.</p>
      <h2>Give regulars something to come back for</h2>
      <p>Members can earn XP as they chat, unlock roles as they level up and chase the high score in <a href="/docs/event-horizon">Event Horizon</a>. If a joke from the chat deserves its own emote, you can ask Acosmibot to make one on Plus, Pro or Max.</p>
      <h2>Start with one thing your server needs</h2>
      <p>The Free plan includes one active custom command, one active Twitch creator and one active YouTube channel per server. Add Acosmibot, pick your server and try one of the <a href="/docs/quick-start">first steps</a>. You can <a href="/pricing">compare plans</a> whenever you need more.</p>
      {invite && <a className="primary" href={invite} onClickCapture={e => { e.currentTarget.href = attributedInvite(invite); }}>Add Acosmibot to Discord <ArrowUpRight size={20} /></a>}
    </>
  );
}

function Dashboard() {
  return (
    <>
      <h2>How much XP does a message earn?</h2>
      <p>It’s a simple question. On the old Leveling page, the answer sat among switches, announcement text and role settings. To check which roles members earned, you had to scroll past the message editors and open another section.</p>
      <p>We updated every server feature page. Now you can see what’s running before you start editing. Open Leveling and you’ll see the message rate, announcement channels and role rewards together.</p>
      <figure className="comparison">
        <div>
          <h3>Before</h3>
          <div className="scrollshot" tabIndex={0} role="region" aria-label="Old Leveling page. Scroll to inspect all settings.">
            <img loading="lazy" src="/images/blog/old.webp" alt="The old Leveling form with XP rates, announcement editors and collapsed reward settings" />
          </div>
          <a href="/images/blog/old.webp">Open the full old page <ArrowUpRight size={16} /></a>
        </div>
        <div>
          <h3>Now</h3>
          <a href="/images/blog/summary.webp"><img loading="lazy" src="/images/blog/summary.webp" alt="Saved Leveling overview with 10 XP per message and two role rewards" /></a>
          <p>The same server awards Regulars at level 5 and Night Crew at level 15. Both are visible before you edit anything.</p>
        </div>
        <figcaption>Both screenshots use the same sample server. Scroll inside the old page or open either image at full size.</figcaption>
      </figure>
      <h2>Change one setting and keep the rest</h2>
      <p>Let’s raise the reward from 10 to 15 XP per message. The change applies to your server. The global leaderboard uses fixed rates.</p>
      <ol>
        <li>Sign in and <a href="/servers">choose your server</a>. Type <strong>Leveling</strong> in <strong>Find a feature</strong>, or open it under <strong>Members &amp; rewards</strong>.</li>
        <li>Choose <strong>Review leveling</strong>. If you’re setting up for the first time, follow the questions in order. For an existing setup, choose <strong>All steps</strong> and jump to <strong>What earns XP?</strong></li>
        <li>Enter <strong>15</strong> under <strong>XP per Message</strong> and select <strong>Review</strong>.</li>
        <li>Look under <strong>Changes to save</strong>. In this example, only message XP changes from 10 to 15. Select <strong>Save leveling</strong> and check the new rate in the overview.</li>
      </ol>
      <figure className="comparison">
        <a href="/images/blog/rate.webp"><img loading="lazy" src="/images/blog/rate.webp" alt="Step two of six with XP per Message set to 15" /></a>
        <a href="/images/blog/review.webp"><img loading="lazy" src="/images/blog/review.webp" alt="Review showing only XP per message changing from 10 to 15" /></a>
        <figcaption>The review shows your choices together and lists the changes separately. Select a row to revisit that step.</figcaption>
      </figure>
      <h2>What if another admin is editing too?</h2>
      <p>Closing the Leveling guide with the × keeps your edits on the page. It doesn’t publish them. If another admin changes the same setting while you’re working, the guide lets you compare the saved value with your draft before you continue.</p>
      <h2>What changed across the dashboard</h2>
      <p>The questions depend on the feature. The idea stays the same whether you’re setting it up for the first time or coming back to make one change.</p>
      <h3>Announcements</h3>
      <p>Open <a href="/docs/twitch">Twitch alerts</a> to see where alerts go and which creators are active. The guide separates who you follow from where to post. You can pause delivery for a creator without removing them from your saved list.</p>
      <h3>Games &amp; fun</h3>
      <p>Under <strong>Games</strong>, you can check each game at a glance. In the server below, eight of nine games are available. Good Deeds is off. To change that one choice, open <strong>Choose games</strong> and jump to it from <strong>All steps</strong>.</p>
      <figure>
        <a href="/images/blog/games.webp"><img loading="lazy" src="/images/blog/games.webp" alt="Games overview with Good Deeds off, eight games on and daily Event Horizon results enabled" /></a>
        <figcaption>The overview also shows where daily Event Horizon results go.</figcaption>
      </figure>
      <h3>Conversation</h3>
      <p>When you write a <a href="/docs/custom-commands">custom command</a>, variables such as <code>{'{user}'}</code> stay highlighted while you type. Backspace removes the whole variable in one go. You can also pause a saved command with its switch and keep the reply for later.</p>
      <p><a href="/docs/leveling">Leveling</a> works on every plan. Free includes one active Twitch creator per server. Plus, Pro and Max each include five. See the <a href="/pricing">full plan comparison</a> for other limits.</p>
      <a className="primary" href="/servers">Open your dashboard <ArrowRight size={19} /></a>
    </>
  );
}

function ChristmasStory() {
  return (
    <>
      <div className="game-night christmas-story">
        <div>
          <Video post={CHRISTMAS} />
          <div className="watch-links">
            <a href={`https://youtube.com/shorts/${CHRISTMAS.video}`}>Watch on YouTube <ArrowUpRight size={16} /></a>
          </div>
        </div>
        <div>
          <h2>Can a hat fit over a hood?</h2>
          <p>elepele opened with “ho ho hooo” and a question. “Acosmibot Santa hat server icon?”</p>
          <p>At 5:45, I asked the guy who’d be wearing it.</p>
          <blockquote>“@Acosmibot can you put a santa hat on acosmibot server icon and make it the new server icon?”</blockquote>
          <p>One minute later, there he was. Same hood, same cyan eyes, same grin. Now with a pom-pom.</p>
        </div>
      </div>
      <h2>The seven words that saved me a second trip</h2>
      <p>If I’d stopped after asking for the hat, I’d have had a festive little robot sitting in chat. The useful bit was <strong>“and make it the new server icon.”</strong></p>
      <p>That gave Acosmibot a second job. Once it sent the picture, it offered to use that same image as our server icon. I checked the preview and clicked <strong>Set icon</strong>. I never had to download the picture or upload it again.</p>
      <p>The Short shows our Discord conversation with a recreation of the approval screen.</p>
      <h2>Give your server icon a holiday makeover</h2>
      <p>On Pro or Max, enable AI chat, image generation and the server management tool. You and Acosmibot both need <strong>Manage Server</strong> permission. Then try this in Discord.</p>
      <blockquote>“@Acosmibot Add a red Santa hat to our current server icon. Keep the face and background the same, and make it the new server icon.”</blockquote>
      <p>Check that the generation preview uses your current icon as the reference before you approve it. When the picture comes back, check the crop. Leave a little room around the pom-pom so it fits inside Discord’s circle. Choose <strong>Set icon</strong> or cancel to keep the current one.</p>
      <p>After Christmas, ask Acosmibot to restore your previous server icon. If you’ve changed it again in the meantime, pick the original from the server’s image library.</p>
      <h2>At 5:47, elepele weighed in</h2>
      <blockquote>“well that was quick”</blockquote>
      <p>I responded with five finger guns. One felt insufficient.</p>
    </>
  );
}

function Article({ post, invite }: { post: Post; invite: string | null }) {
  const intro = post.path === INTRO.path;
  const next = post === CHRISTMAS ? GAME_NIGHT : intro ? DASHBOARD : INTRO;
  return (
    <article className="article">
      <a className="back" href="/blog"><ChevronLeft size={18} /> Acosmibot Blog</a>
      <Byline post={post} />
      <h1>{post.title}</h1>
      <p className="dek">{post.description}</p>
      {post !== CHRISTMAS && post.path !== GAME_NIGHT.path && (
        <>
          <Video post={post} />
          <div className="watch-links">
            <a href={`https://youtu.be/${post.video}`}>Watch on YouTube <ArrowUpRight size={16} /></a>
            {intro && <a href={`https://youtube.com/shorts/${INTRO.short}`}>Watch the Short <ArrowUpRight size={16} /></a>}
          </div>
        </>
      )}
      <div className="prose">
        {post === CHRISTMAS ? <ChristmasStory /> : post.path === GAME_NIGHT.path ? <GameNight /> : intro ? <Meet invite={invite} /> : <Dashboard />}
        <p className="related">Also on the blog <a href={next.path}>{next.title} <ArrowRight size={18} /></a></p>
      </div>
    </article>
  );
}

export function BlogContent({ path, invite }: { path: string; invite: string | null }) {
  const post = POSTS.find(item => item.path === path);
  return <main className="blog-main" id="main">{post ? <Article post={post} invite={invite} /> : <BlogIndex />}</main>;
}
