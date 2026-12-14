import { Guide, step } from '@/features/setup/Guide';
import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, BarChart3 } from 'lucide-react';
import { FeatureToggle, LoadingSpinner } from '@/components/ui';
import { useDirtyState } from '@/hooks/useDirtyState';
import type { BetterEmbedsConfig } from '@/types/features';
import { useBetterEmbedsConfig } from './useBetterEmbedsConfig';
import { BetterEmbedsUsagePanel } from './BetterEmbedsUsagePanel';
import { useGuildStore } from '@/store/guild';
import { getGuildTier, hasGuildAnalyticsAccess } from '@/features/analytics/entitlement';
import { upgradePath } from '@/lib/plans';

export const BetterEmbedsPage: React.FC = () => {
  const { guildId } = useParams<{ guildId: string }>();
  const guild = useGuildStore((state) => state.guilds.find((item) => item.id === guildId));
  const tier = getGuildTier(guild);
  const hasAnalytics = hasGuildAnalyticsAccess(tier);
  const { data, isLoading, save, isSaving } = useBetterEmbedsConfig(guildId!);
  const { form, setForm, isDirty, resetForm, review } = useDirtyState<BetterEmbedsConfig>(data);

  if (isLoading || !guild || tier === null) return <LoadingSpinner />;
  if (!form)
    return (
      <div className="feature-page">
        <p>Unable to load embed settings.</p>
      </div>
    );

  return (
    <div className="feature-page">
      <div className="page-header text-start mt-0 mb-4">
        <h1>Social link previews</h1>
        <p>Automatically replace supported social links with versions that embed reliably in Discord.</p>
      </div>

      <Guide
        onDiscard={resetForm}
        summary={
          (['instagram', 'twitter', 'bluesky', 'tiktok', 'reddit'] as const).filter((k) => form[k].enabled)
            .length + ' of 5 networks enabled'
        }
        review={review}
        name="Social link previews"
        action="Choose networks"
        finish="Save settings"
        busy={isSaving}
        unchanged={!isDirty}
        onApply={() => save(form)}
        steps={[
          step(
            'Which links should get a better preview?',
            'The original message stays in place. The bot needs Send Messages and Manage Messages to suppress and replace the preview.',
            (['instagram', 'twitter', 'bluesky', 'tiktok', 'reddit'] as const)
              .filter((k) => form[k].enabled)
              .join(', ') || 'All off',
            <div className="feature-toggle-ledger">
              <FeatureToggle
                enabled={form.instagram.enabled}
                onChange={(enabled) =>
                  setForm({
                    instagram: { ...form.instagram, enabled },
                  })
                }
                label="Instagram"
                description="Use InstagramFix with KKInstagram fallback for posts, reels, stories, and Instagram TV links."
                credits={[
                  { label: 'InstagramFix', href: 'https://instagramfix.com' },
                  { label: 'KKInstagram', href: 'https://kkinstagram.com' },
                ]}
              />

              <FeatureToggle
                enabled={form.twitter.enabled}
                onChange={(enabled) =>
                  setForm({
                    twitter: { ...form.twitter, enabled },
                  })
                }
                label="X (Twitter)"
                description="Use FixupX or FxTwitter for X and Twitter status links."
                credits={[
                  { label: 'FixupX', href: 'https://fixupx.com' },
                  { label: 'FxTwitter', href: 'https://fxtwitter.com' },
                ]}
              />

              <FeatureToggle
                enabled={form.bluesky.enabled}
                onChange={(enabled) =>
                  setForm({
                    bluesky: { ...form.bluesky, enabled },
                  })
                }
                label="Bluesky"
                description="Use FxBluesky for Bluesky post links."
                credits={[{ label: 'FxBluesky', href: 'https://fxbsky.app' }]}
              />

              <FeatureToggle
                enabled={form.tiktok.enabled}
                onChange={(enabled) =>
                  setForm({
                    tiktok: { ...form.tiktok, enabled },
                  })
                }
                label="TikTok"
                description="Use fxTikTok for playable videos, photos, captions, hashtags, and short links."
                credits={[{ label: 'fxTikTok', href: 'https://tnktok.com' }]}
              />

              <FeatureToggle
                enabled={form.reddit.enabled}
                onChange={(enabled) =>
                  setForm({
                    reddit: { ...form.reddit, enabled },
                  })
                }
                label="Reddit"
                description="Use vxreddit for improved Reddit post, gallery, and video embeds."
                credits={[{ label: 'vxreddit', href: 'https://vxreddit.com' }]}
              />
            </div>,
          ),
        ]}
      />
      {hasAnalytics ? (
        <BetterEmbedsUsagePanel guildId={guildId!} />
      ) : (
        <section
          className="better-embeds-usage better-embeds-usage--locked"
          aria-labelledby="better-embeds-reporting-title"
        >
          <BarChart3 aria-hidden="true" />
          <div>
            <h2 id="better-embeds-reporting-title">Replacement reporting starts with Plus</h2>
            <p>
              Unlock forward-only platform activity, delivery health, and weekly recap reporting.
              Social link previews themselves remain available on Free.
            </p>
          </div>
          <Link to={upgradePath(guildId)} className="btn">
            View Plus <ArrowRight aria-hidden="true" />
          </Link>
        </section>
      )}
    </div>
  );
};
