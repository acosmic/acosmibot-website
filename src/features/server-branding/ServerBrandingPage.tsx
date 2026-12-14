import { Guide, step, choice } from '@/features/setup/Guide';
import React from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Palette } from 'lucide-react';
import type { ServerImageKind } from '@/api/serverImages';
import { IMAGE_KINDS, ServerImagesPanel } from '@/features/server-images/ServerImagesPanel';
import { useServerImages } from '@/features/server-images/useServerImages';
import { EmojiPacksPanel } from './EmojiPacksPanel';
import { useEmojiPacks } from './useEmojiPacks';
import '@/features/server-images/ServerImagesPage.css';

type Tab = ServerImageKind | 'emoji';
const TABS: Tab[] = ['icon', 'banner', 'splash', 'emoji'];

/** Server icon, banner, invite background and emoji packs in one place (Plus and higher). */
export const ServerBrandingPage: React.FC = () => {
  const { guildId = '' } = useParams<{ guildId: string }>();
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab') as Tab | null;
  const tab: Tab = requested && TABS.includes(requested) ? requested : 'icon';
  const [draft, setDraft] = React.useState<Tab>(tab);
  const types: [Tab,string][] = [...IMAGE_KINDS.map(item=>[item.kind,item.label] as [Tab,string]), ['emoji','Emoji packs']];
  const images = useServerImages(guildId).query.data?.images ?? [];
  const packCount = useEmojiPacks(guildId).query.data?.packs.length ?? 0;

  React.useEffect(() => { setDraft(tab); }, [tab]);
  const select = (next: Tab) => setParams(next === 'icon' ? {} : { tab: next }, { replace: true });

  return (
    <div className="feature-page server-images-page">
      <header className="page-header text-start mt-0 mb-4">
        <span className="server-images-kicker"><Palette aria-hidden="true" /> Server identity</span>
        <h1>Server Branding</h1>
        <p>
          Your server's icon, banner, invite background and emojis, all in one place. Everything Acosmibot replaces is
          saved first, so you can always switch back.
        </p>
      </header>

      <Guide key={`guide-${tab}`} name="Server appearance" action="Choose a starting point" finish="Open library" onApply={()=>select(draft)}
        note="The library opens below. Applying a change requires a separate confirmation. Server branding requires Plus or higher."
        steps={[
          step('What should change?', 'Use an icon for the server list, a banner for the server header or an invite background for new arrivals.',
            types.find(([id])=>id===draft)?.[1], choice(draft,setDraft,types)),
          step('Check Discord access', draft==='emoji'?'Check the server’s available emoji slots and the bot’s expression permissions.':'Check that Acosmibot has Manage Server. Discord decides whether your server supports banners and invite backgrounds.',
            draft==='emoji'?packCount+' packs':images.filter(img=>img.kind===draft).length+' saved images',
            <p>Review the library and select an upload or saved item before applying.</p>),
        ]}/>
      <div className="server-images-tabs" role="tablist" aria-label="Branding type">
        {IMAGE_KINDS.map((item) => (
          <TabButton key={item.kind} active={tab === item.kind} label={item.label}
            count={images.filter((image) => image.kind === item.kind).length} onClick={() => select(item.kind)} />
        ))}
        <span className="server-images-tabs__divider" aria-hidden="true" />
        <TabButton active={tab === 'emoji'} label="Emoji Packs" count={packCount} onClick={() => select('emoji')} />
      </div>

      {tab === 'emoji' ? <EmojiPacksPanel /> : <ServerImagesPanel key={tab} kind={tab} />}
    </div>
  );
};

const TabButton: React.FC<{ active: boolean; label: string; count: number; onClick: () => void }> = ({
  active, label, count, onClick,
}) => (
  <button type="button" role="tab" aria-selected={active} className={`server-images-tab${active ? ' is-active' : ''}`} onClick={onClick}>
    {label}
    <span className="server-images-tab__count">{count}</span>
  </button>
);
