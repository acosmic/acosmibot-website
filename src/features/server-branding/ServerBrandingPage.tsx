import { Guide, step, choice } from '@/features/setup/Guide';
import React from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ImageOff, Palette } from 'lucide-react';
import type { ServerImageKind } from '@/api/serverImages';
import { IMAGE_KINDS, ServerImagesPanel } from '@/features/server-images/ServerImagesPanel';
import { useServerImages } from '@/features/server-images/useServerImages';
import { EmojiPacksPanel } from './EmojiPacksPanel';
import { useEmojiPacks } from './useEmojiPacks';
import '@/features/server-images/ServerImagesPage.css';
import './brandingOverview.css';

type Tab = ServerImageKind | 'emoji';
const TABS: Tab[] = ['icon', 'banner', 'splash', 'emoji'];

/** Server icon, banner, invite background and emoji packs in one place (Plus and higher). */
export const ServerBrandingPage: React.FC = () => {
  const { guildId = '' } = useParams<{ guildId: string }>();
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab') as Tab | null;
  const tab: Tab = requested && TABS.includes(requested) ? requested : 'icon';
  const [draft, setDraft] = React.useState<Tab>(tab);
  const types: [Tab, string][] = [
    ...IMAGE_KINDS.map((item) => [item.kind, item.label] as [Tab, string]),
    ['emoji', 'Emoji packs'],
  ];
  const artwork = useServerImages(guildId).query;
  const emoji = useEmojiPacks(guildId).query;
  const images = artwork.data?.images ?? [];
  const packs = emoji.data?.packs ?? [];
  const packCount = packs.length;
  const livePacks = packs.filter(pack => pack.live).map(pack => pack.name);
  const liveEmoji = emoji.data?.live?.emojis ?? [];

  React.useEffect(() => {
    setDraft(tab);
  }, [tab]);
  const select = (next: Tab) => setParams(next === 'icon' ? {} : { tab: next }, { replace: true });

  return (
    <div className="feature-page server-images-page">
      <header className="page-header text-start mt-0 mb-4">
        <span className="server-images-kicker">
          <Palette aria-hidden="true" /> Server identity
        </span>
        <h1>Server Branding</h1>
        <p>
          Your server's icon, banner, invite background and emojis, all in one place. Everything Acosmibot replaces
          is saved first, so you can always switch back.
        </p>
      </header>

      <Guide
        library
        wide
        name="Server appearance"
        action="Open library"
        finish="Done"
        onApply={() => select(draft)}
        summary={artwork.data?.locked ? 'View only · Plus or higher to change artwork' : 'Currently on Discord'}
        overview={
          <>
            {artwork.data ? (
              <div className="brand-current">
                {IMAGE_KINDS.map(({ kind, label }) => {
                  const current = artwork.data.current?.[kind];
                  const library = images.filter(image => image.kind === kind);
                  const name = library.find(image => image.current)?.label;
                  return (
                    <figure key={kind}>
                      <div data-kind={kind}>
                        {current?.url ? <img src={current.url} alt={'Current ' + label} />
                          : <ImageOff size={24} aria-hidden />}
                      </div>
                      <figcaption>{label}
                        <small>{current?.url ? name || 'On Discord' : 'Not set'} · {library.length} saved</small>
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
            ) : artwork.isError ? 'Couldn’t load server artwork.' : 'Loading artwork…'}
            {emoji.data ? (
              <div className="brand-emoji">
                <div>Emoji packs
                  <small>{livePacks.length ? livePacks.join(', ') + ' · ' : ''}{liveEmoji.length} on Discord · {packCount} packs saved</small>
                </div>
                {liveEmoji.slice(0, 8).map(item => <img key={item.id} src={item.url} alt={item.name} title={item.name} />)}
                {liveEmoji.length > 8 && <span>+{liveEmoji.length - 8}</span>}
              </div>
            ) : emoji.isError ? ' Couldn’t load emoji packs.' : ' Loading emoji packs…'}
          </>
        }
        steps={[
          step(
            'What do you want to change?',
            'Choose the artwork members see in Discord.',
            types.find(([id]) => id === draft)?.[1],
            choice(draft, setDraft, types),
          ),
          step(
            types.find(([id]) => id === draft)?.[1] ?? 'Library',
            draft === 'emoji'
              ? 'Check the server’s available emoji slots and the bot’s expression permissions.'
              : 'Requires Manage Server. Banner and invite options depend on Discord.',
            draft === 'emoji'
              ? packCount + ' packs'
              : images.filter((img) => img.kind === draft).length + ' saved images',

            draft === 'emoji' ? <EmojiPacksPanel /> : <ServerImagesPanel key={draft} kind={draft} />,
          ),
        ]}
      />
    </div>
  );
};
