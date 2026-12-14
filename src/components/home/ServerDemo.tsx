import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Bell, Check, ChevronDown, Hash, Headphones, Mic, Pin,
  Radio, RotateCcw, SendHorizontal, Settings, Users, Volume2,
} from 'lucide-react';
import {
  BOT_AVATAR, DiscordMessage, Embed, LYRA, Mention, NOVA, ORION, SampleRank,
  StreamLiveScene, VEGA,
} from './DiscordShowcase';
import './server-demo.css';

const channels = [
  { id: 'roles', task: 'reaction-roles', action: 'Set up reaction roles' },
  { id: 'live-now', task: 'twitch', action: 'Set up Twitch alerts' },
  { id: 'level-ups', task: 'leveling', action: 'Set up leveling' },
] as const;

const roles = [
  { name: 'Game Night', emoji: '🎮', count: 17, detail: 'Join weekend games' },
  { name: 'Movie Club', emoji: '🎬', count: 9, detail: 'Catch the next watch party' },
  { name: 'Stream Alerts', emoji: '🔔', count: 31, detail: 'Hear when Vega goes live' },
];

type Channel = typeof channels[number];
const sampleMessage = 'Count me in for game night!';

function SampleRoles() {
  const [picked, setPicked] = useState<string[]>([]);
  const [notice, setNotice] = useState('');

  function toggle(name: string) {
    const adding = !picked.includes(name);
    setPicked(adding ? [...picked, name] : picked.filter(role => role !== name));
    setNotice(adding ? `You now have the @${name} role.` : `Removed the @${name} role.`);
  }

  return (
    <>
      <DiscordMessage author={LYRA.name} avatar={LYRA.avatar} time="7:28 PM">
        <p className="dc-text">How do I get a ping for game night?</p>
      </DiscordMessage>
      <DiscordMessage author="Acosmibot" avatar={BOT_AVATAR} app time="7:29 PM">
        <Embed title="Pick your roles" color="#67dff7">
          <p>Tap a reaction to join. Tap it again to leave.</p>
          {roles.map(role => (
            <div className="demo-role" key={role.name}>
              <span aria-hidden="true">{role.emoji}</span>
              <div><Mention>{role.name}</Mention> {role.detail}</div>
            </div>
          ))}
        </Embed>
        <div className="dc-reactions" role="group" aria-label="Choose your roles">
          {roles.map(({ name, emoji, count }) => {
            const mine = picked.includes(name);
            return (
              <button type="button" key={name} aria-label={name} title={name} aria-pressed={mine}
                className={`dc-reaction${mine ? ' is-mine' : ''}`} onClick={() => toggle(name)}>
                <span aria-hidden="true">{emoji}</span><b>{count + Number(mine)}</b>
              </button>
            );
          })}
        </div>
        <div className="demo-notice" role="status">
          {notice && <><Check size={15} aria-hidden="true" />{notice}</>}
        </div>
      </DiscordMessage>
    </>
  );
}

function SampleStream() {
  const [live, setLive] = useState(false);
  return (
    <>
      <div aria-live="polite">
        {live ? <StreamLiveScene /> : (
          <DiscordMessage author={VEGA.name} avatar={VEGA.avatar} time="7:29 PM">
            <p className="dc-text">Going for a new Event Horizon record tonight. Starting in a minute!</p>
            <div className="demo-stream">
              <img src="/images/showcase/event-horizon-key-art.webp" alt="Event Horizon" />
              <span>Offline</span>
            </div>
          </DiscordMessage>
        )}
      </div>
      <button className="demo-trigger" type="button" onClick={() => setLive(!live)}>
        {live ? <RotateCcw size={16} /> : <Radio size={17} />}
        {live ? 'Reset stream' : 'Start sample stream'}
      </button>
    </>
  );
}

function SampleLeveling() {
  const [draft, setDraft] = useState(sampleMessage);
  const [sent, setSent] = useState('');
  return (
    <>
      {sent && <DiscordMessage author={NOVA.name} avatar={NOVA.avatar} time="7:31 PM">
        <p className="dc-text">{sent}</p>
      </DiscordMessage>}
      <DiscordMessage author="Acosmibot" avatar={BOT_AVATAR} app time={sent ? '7:31 PM' : '7:30 PM'}>
        <p className="dc-text" role="status">
          <Mention>Nova</Mention> {sent
            ? <>earned 10 XP and reached <strong>level 34</strong>! Welcome to <Mention>Regulars</Mention> 🎉</>
            : <>needs 10 XP to reach <strong>level 34</strong>. One more message!</>}
        </p>
        <SampleRank leveledUp={!!sent} />
      </DiscordMessage>
      {sent ? (
        <button className="demo-trigger" type="button" onClick={() => setSent('')}>
          <RotateCcw size={16} /> Try again
        </button>
      ) : (
        <form className="demo-compose" onSubmit={event => {
          event.preventDefault();
          if (draft.trim()) setSent(draft.trim());
        }}>
          <input aria-label="Sample message as Nova" value={draft} maxLength={90}
            onChange={e => setDraft(e.target.value)} placeholder="Message #level-ups" />
          <button type="submit" aria-label="Send sample message" disabled={!draft.trim()}>
            <SendHorizontal size={21} />
          </button>
        </form>
      )}
    </>
  );
}

/** Local interactions only. Opening the dashboard is a separate, explicit link. */
export function ServerDemo() {
  const [channel, setChannel] = useState<Channel>(channels[0]);
  return (
    <section className="server-demo" aria-label="Interactive Discord demo">
      <div className="demo-heading">
        <span><i /> Interactive demo</span>
        <span>Sample server · Nothing posts to Discord</span>
      </div>
      <div className="demo-window">
        <aside className="demo-rail">
          <div className="demo-server">Starlight Lounge <ChevronDown size={16} /></div>
          <div className="demo-category"><ChevronDown size={13} /> Text channels</div>
          <div className="demo-channels" role="group" aria-label="Sample channels">
            {channels.map(item => (
              <button key={item.id} type="button" aria-pressed={channel.id === item.id}
                onClick={() => setChannel(item)}>
                <Hash size={18} aria-hidden="true" />{item.id}
              </button>
            ))}
          </div>
          <div className="demo-voice" aria-hidden="true">
            <div className="demo-category"><ChevronDown size={13} /> Voice channels</div>
            <div><Volume2 size={17} /> Lounge</div>
            {[ORION, VEGA].map(person => (
              <div key={person.name}><img src={person.avatar} alt="" />{person.name}</div>
            ))}
          </div>
          <div className="demo-profile">
            <div><img src={NOVA.avatar} alt="" /><i /></div>
            <span>Nova<small>Online</small></span>
            <Mic /><Headphones /><Settings />
          </div>
        </aside>
        <div className="demo-chat">
          <div className="demo-channel">
            <Hash size={20} aria-hidden="true" /><strong>{channel.id}</strong>
            <span aria-hidden="true"><Bell /><Pin /><Users /></span>
          </div>
          <div className="demo-feed">
            <div className="demo-date">Today</div>
            <div hidden={channel.id !== 'roles'}><SampleRoles /></div>
            <div hidden={channel.id !== 'live-now'}><SampleStream /></div>
            <div className="demo-level" hidden={channel.id !== 'level-ups'}><SampleLeveling /></div>
          </div>
        </div>
      </div>
      <div className="demo-footer">
        <span>Switch channels to try each feature</span>
        <Link to={`/servers?task=${channel.task}`}>{channel.action} <ArrowRight size={17} /></Link>
      </div>
    </section>
  );
}
