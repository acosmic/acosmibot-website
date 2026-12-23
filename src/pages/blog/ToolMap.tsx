import React from 'react';
import { MessagesSquare, Palette, Telescope, Shield, Trophy, Bird } from 'lucide-react';

const routes = [
  { title: 'Chat & plans', icon: MessagesSquare, tools: [
    ['Poll drafts', 'Can you make a poll from what we just discussed?'],
    ['Reminders', 'Remind me every Friday at 7 PM Central to host game night.'],
    ['Channel summaries', 'What did I miss in this channel over the last hour?'],
    ['Member memory', 'What do you remember about me?'],
  ] },
  { title: 'Art & motion', icon: Palette, tools: [
    ['Image generation', 'Draw a tiny moon base for our game night poster.'],
    ['Image analysis', 'What does the error in this screenshot mean?'],
    ['Animated clips', 'Make a looping clip of a paper rocket taking off.'],
    ['Emote creation', 'Turn this picture into a server emote called liftoff.'],
  ] },
  { title: 'Search & help', icon: Telescope, tools: [
    ['Web search', 'Search the web for the next lunar eclipse in Texas.'],
    ['Image search', 'Find a photo of the moon over Austin.'],
    ['Acosmibot docs', 'How do I set up Twitch alerts?'],
    ['Weather', 'What’s the forecast for Austin, Texas?'],
  ] },
  { title: 'Server controls', icon: Shield, tools: [
    ['Channel permissions', 'Let the Raiders role send messages in #raid-plans.'],
    ['Server branding', 'Set this attached picture as our server icon.'],
    ['Saved server images', 'Show me our previous server icons.'],
    ['AI credit settings', 'How many AI credits do I have left?'],
  ] },
  { title: 'Games & stats', icon: Trophy, tools: [
    ['Server stats', 'Who’s leading in levels on this server?'],
    ['Global stats', 'Which features get the most use across all servers?'],
    ['World of Warcraft', 'Show me the gear for Rhino on Illidan, US Retail.'],
    ['League of Legends', 'Show me the last match for StarPilot#1234 on NA.'],
  ] },
  { title: 'People & discovery', icon: Bird, tools: [
    ['Discord info', 'Who joined our server most recently?'],
    ['Emote details', 'What’s happening in this custom emote?'],
    ['Bird of the Day', 'What’s today’s Bird of the Day?'],
    ['Bird calls', 'Let me hear a barred owl.'],
  ] },
];

export function ToolMap() {
  const [selected, select] = React.useState(routes[0].tools[0]);
  const group = routes.findIndex(route => route.tools.includes(selected));
  return (
    <figure className="tool-map" aria-label="Acosmibot AI tools grouped by task">
      <div className="tool-network">
        <svg viewBox="0 0 900 720" preserveAspectRatio="none" aria-hidden="true">
          {routes.map(({title}, i) => {
            const x = i % 2 ? 640 : 260;
            const y = 120 + Math.floor(i / 2) * 240;
            const d = `M450 360 C450 ${y} 450 ${y} ${x} ${y}`;
            return <g key={title}><path d={d} /><path className={i === group ? 'signal' : 'idle'} d={d} /></g>;
          })}
        </svg>
        <div className="tool-hub">
          <img width="96" height="96" src="/images/acosmibot-logo.png" alt="Acosmibot" />
          <div role="status" aria-atomic="true">
            <strong>{selected[0]}</strong>
            <span>“@Acosmibot {selected[1]}”</span>
          </div>
        </div>
        {routes.map(({title, icon: Icon, tools}, i) => (
          <section key={title} className={i === group ? 'lit' : ''}>
            <h3><Icon size={19} aria-hidden="true" />{title}</h3>
            {tools.map(tool => (
              <React.Fragment key={tool[0]}>
                <button type="button" aria-pressed={selected === tool} onClick={() => select(tool)}>{tool[0]}</button>
                {selected === tool && <span className="mobile-example" aria-hidden="true">“@Acosmibot {tool[1]}”</span>}
              </React.Fragment>
            ))}
          </section>
        ))}
      </div>
      <figcaption>Choose a tool to see an example. These buttons only show sample messages. Availability depends on your plan, server settings, permissions and usage limits.</figcaption>
    </figure>
  );
}

export function GameNight() {
  return (
    <>
      <div className="game-night">
        <video controls playsInline preload="none" poster="/images/blog/game-night.jpg" width="540" height="960" aria-label="Game night demo with open captions">
          <source src="/videos/chat-to-poll.mp4" type="video/mp4" />
          <track kind="captions" src="/videos/chat-to-poll.vtt" srcLang="en" label="English" />
        </video>
        <div>
          <h2>Where did the answers come from?</h2>
          <p>In the demo, R1-N0 asks, “Friday for game night?” F-5T4R counters with Saturday. C0-LD tags the bot.</p>
          <blockquote>“@Acosmibot Can you make a poll from what we just discussed?”</blockquote>
          <p>Read that request again. Neither day appears in it. Acosmibot picks up both suggestions from the recent conversation in the same channel and drafts a question.</p>
          <p><strong>Which night should we play?</strong><br />Friday or Saturday</p>
        </div>
      </div>
      <h2>You decide when the vote goes live</h2>
      <p>With <a href="/docs/ai">AI chat</a> and <strong>Poll drafts</strong> enabled, choose <strong>Review poll</strong> to open your private preview. If someone just suggested Sunday, add it with <strong>Edit</strong>. Check the channel, choices and duration, then choose <strong>Post poll</strong> or cancel. You and the bot both need permission to send messages and create polls there.</p>
      <p>Recent context is limited. In a busy channel, reply directly to the message with the choices or include them in your request. You can also start from scratch with <code>/server poll</code>.</p>
      <h2>What else can you ask Acosmibot?</h2>
      <p>Follow the cyan line to see how a message reaches one of 24 tools. Try <strong>Reminders</strong> for the next game night or <strong>Server stats</strong> to check T-04D’s claim to first place.</p>
      <ToolMap />
      <h2>Friday won. Who’s hosting?</h2>
      <p>C0-LD volunteers and asks, “@Acosmibot Remind me every Friday at 7 PM about game night.” With AI reminders enabled, that sets a <a href="/docs/reminders">weekly DM</a> for C0-LD. Add a time zone if your group plays across regions.</p>
      <p>As for the leaderboard, R1-N0 is still one level ahead. Sorry, T-04D.</p>
      <a className="primary" href="/docs/ai">Set up AI chat</a>
    </>
  );
}
