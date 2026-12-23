import { attributedInvite } from '../lib/acquisition';
import { Application } from '@/features/partners/Application';
import { offerPeriod } from '@/utils/offer';
import { PlanFinder } from '@/features/setup/PlanFinder';
import '@/features/setup/setup.css';
import { pricingContext, setupUrl, taskFrom, taskTitle } from '@/features/setup/tasks';
/**
 * THESIS: Pricing is an orbit-selection instrument, not a stack of isolated sales cards.
 * OWN-WORLD: Observatory void, cyan trajectories, compact telemetry, and four plan stations.
 * STORY: See the shared free core, compare added capacity, then select a server for checkout.
 * FIRST VIEWPORT: Offer copy and billing control sit beside a live four-station orbit diagram.
 * FORM: Fourth-ranked “plan trajectory” structure; established constellation world; seed 65fbf8bd.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueries } from '@tanstack/react-query';
import { ArrowRight, BarChart3, Bot, Check, Gem, Radio, ShieldCheck, Sparkles, X } from 'lucide-react';
import { PublicNav } from '@/components/layout/PublicNav';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { PremiumTierIcon, PREMIUM_TIER_LABELS as TIER_LABELS } from '@/components/ui';
import { guildApi } from '@/api/guilds';
import { subscriptionsApi, type BillingInterval, type PremiumTier, type SubscriptionCatalogRow, type SubscriptionQuotaCatalog } from '@/api/subscriptions';
import { showToast } from '@/utils/toast';
import { useAuthStore } from '@/store/auth';
import { trackEvent } from '@/lib/analytics';
import { startLogin } from '@/lib/auth';
import { inviteUrl as runtimeInviteUrl } from '@/lib/runtimeConfig';
import type { Guild } from '@/types/guild';
import '@/styles/pricing.css';

const parsePriceAmount = (price: string) => Number(price.replace(/[^0-9.]/g, '')) || 0;

interface TierCardDef {
  tier: PremiumTier;
  monthlyPrice?: string;
  monthlyIntroPrice?: string;
  launchOfferMonths?: number;
  launchOfferPercent?: number;
  annualPrice?: string;
  description: string;
  fit: string;
  popular?: boolean;
  ctaLabel?: string;
  ctaNote?: string;
  features: Array<{ text: string; disabled?: boolean }>;
}

const TIERS: TierCardDef[] = [
  {
    tier: 'free',
    monthlyPrice: '$0',
    description: 'Core community systems for getting started.',
    fit: 'For new or casual servers',
    ctaLabel: 'Current Plan',
    features: [
      { text: 'Leveling & XP system' },
      { text: 'Economy, games & gambling' },
      { text: 'Server overview' },
      { text: 'Better Social Embeds' },
      { text: '1 Twitch streamer tracking' },
      { text: '1 YouTube streamer tracking' },
      { text: '1 Kick streamer tracking' },
      { text: 'X post alerts require Plus', disabled: true },
      { text: 'Server analytics & weekly recaps require Plus', disabled: true },
      { text: '1 custom command' },
      { text: '1 reaction role message' },
      { text: '5 custom embeds' },
      { text: 'No AI memory, custom personalities, or ambient replies', disabled: true },
    ],
  },
  {
    tier: 'plus',
    description: 'More automation capacity for active community servers.',
    fit: 'Best for growing Discords',
    ctaLabel: 'Select Server',
    ctaNote: 'Billed per server',
    features: [
      { text: 'Everything in Free, and:' },
      { text: '5 Twitch streamers tracking' },
      { text: '5 YouTube streamers tracking' },
      { text: '5 Kick streamers tracking' },
      { text: '1 X account for post alerts' },
      { text: '7, 30 & 90-day server analytics' },
      { text: 'Custom scheduled weekly recaps' },
      { text: 'Better Social Embeds reporting' },
      { text: '25 custom commands' },
      { text: '10 reaction role messages' },
      { text: '100 custom embeds' },
      { text: 'AI custom server emotes' },
      { text: 'Priority support' },
      { text: 'No AI memory, custom personalities, or ambient replies', disabled: true },
    ],
  },
  {
    tier: 'pro',
    description: 'Plus limits with larger AI allowances, memory, and personalities.',
    fit: 'For servers that want AI built in',
    popular: true,
    ctaLabel: 'Select Server',
    ctaNote: 'Billed per server',
    features: [
      { text: 'Everything in Plus, and:' },
      { text: '3 X accounts for post alerts' },
      { text: 'Custom AI personalities' },
      { text: 'Per-user AI memory' },
      { text: 'Ambient AI replies' },
    ],
  },
  {
    tier: 'max',
    description: 'Higher AI usage for servers with heavier assistant workflows.',
    fit: 'For AI-heavy communities',
    ctaLabel: 'Select Server',
    ctaNote: 'Billed per server',
    features: [
      { text: 'Everything in Plus, and:' },
      { text: '3 X accounts for post alerts' },
      { text: 'Custom AI personalities' },
      { text: 'Per-user AI memory' },
      { text: 'Ambient AI replies' },
    ],
  },
];

const formatCurrency = (amountCents: number | undefined, currency: string | undefined) => {
  if (amountCents === undefined || !currency) return undefined;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
    maximumFractionDigits: 2,
  }).format(amountCents / 100);
};

const formatCatalogPrice = (row: SubscriptionCatalogRow | undefined) => {
  if (!row) return undefined;
  return formatCurrency(row.unit_amount_cents, row.currency);
};

const catalogRowsForTier = (catalog: SubscriptionCatalogRow[], tier: PremiumTier) =>
  catalog.filter((row) => row.tier === tier);

const formatQuotaValue = (value: unknown) => {
  if (value === null || value === undefined || value === '') return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric >= 0 ? Math.trunc(numeric).toLocaleString() : null;
};

const buildCatalogFeatures = (def: TierCardDef, catalog: SubscriptionCatalogRow[], quotasByTier: SubscriptionQuotaCatalog) => {
  const rows = catalogRowsForTier(catalog, def.tier);
  const quotas = quotasByTier[def.tier] ?? rows[0]?.quotas;
  if (!quotas) return def.features;
  const features = [...def.features];
  const firstUnavailableFeature = features.findIndex((feature) => feature.disabled);
  const dailyAiActions = formatQuotaValue(quotas.daily_ai_actions);
  const monthlyAiActions = formatQuotaValue(quotas.monthly_ai_actions);

  // Every plan includes AI chat and the metered AI tools within these
  // allowances (2026-11-11); values come from core TIER_LIMITS.
  const aiFeatures: TierCardDef['features'] = [];
  if (dailyAiActions !== null && monthlyAiActions !== null) {
    aiFeatures.push({ text: `AI chat - ${dailyAiActions}/day and ${monthlyAiActions}/month` });
  }
  const aiQuotaFeatures = [
    ['image_monthly_limit', 'medium images/month'],
    ['image_analysis_monthly_limit', 'vision analyses/month'],
    ['web_search_monthly_limit', 'web searches/month'],
    ['image_search_monthly_limit', 'web image searches/month'],
    ['channel_summary_monthly_limit', 'fresh channel summaries/month'],
  ] as const;
  aiQuotaFeatures.forEach(([field, label]) => {
    const value = formatQuotaValue(quotas[field]);
    if (value !== null && value !== '0') aiFeatures.push({ text: `${value} ${label}` });
  });
  if (firstUnavailableFeature >= 0) features.splice(firstUnavailableFeature, 0, ...aiFeatures);
  else features.push(...aiFeatures);
  return features;
};

export const PricingPage: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [searchParams, setSearchParams] = useSearchParams();

  const [applying, setApplying] = useState(false);
  useEffect(() => {
    if (isAuthenticated && sessionStorage.getItem('partner-return')) {
      sessionStorage.removeItem('partner-return');
      setApplying(true);
    }
  }, [isAuthenticated]);
  const [pickerTier, setPickerTier] = useState<Exclude<PremiumTier, 'free'> | null>(null);
  const [billingInterval, setBillingInterval] = useState<BillingInterval>('monthly');
  const context = pricingContext(searchParams);
  const preselectGuildId = context.get('guild');
  const task = taskFrom(context.get('task'));
  const sections = context.get('sections');
  const capacity = Number(context.get('capacity'));
  const returnToList = capacity > 0 && !!task;
  const returnLabel = task === 'reaction-roles' ? 'Reaction Roles' : task === 'embeds' ? 'Message builder'
    : task === 'custom-commands' ? 'Custom Commands' : task ? taskTitle(task) : 'server overview';

  const catalogQuery = useQuery({
    queryKey: ['subscription-catalog'],
    queryFn: () => subscriptionsApi.getCatalog(),
    staleTime: 300_000,
    retry: false,
  });
  const catalog = catalogQuery.data?.catalog ?? [];
  const quotasByTier = catalogQuery.data?.quotas ?? {};
  const launchPromotion = catalogQuery.data?.launch_promotion;
  const launchPromotionActive = Boolean(
    launchPromotion?.active && launchPromotion.eligible_cadences.includes('monthly'),
  );
  const pricingAvailable = catalog.length === 6;
  const displayTiers = TIERS.map((def) => {
    const rows = catalogRowsForTier(catalog, def.tier);
    const monthlyRow = rows.find((row) => row.cadence === 'monthly');
    const introAmount = def.tier === 'free'
      ? undefined
      : launchPromotion?.discounted_monthly_amounts_cents[def.tier];
    return {
      ...def,
      monthlyPrice: def.tier === 'free' ? '$0' : formatCatalogPrice(monthlyRow),
      monthlyIntroPrice: launchPromotionActive
        ? formatCurrency(introAmount, monthlyRow?.currency)
        : undefined,
      launchOfferMonths: launchPromotionActive ? launchPromotion?.duration_in_months : undefined,
      launchOfferPercent: launchPromotionActive ? launchPromotion?.percent_off : undefined,
      annualPrice: def.tier === 'free' ? undefined : formatCatalogPrice(rows.find((row) => row.cadence === 'annual')),
      features: buildCatalogFeatures(def, catalog, quotasByTier),
    };
  });

  // Admin-controlled kill switch; fails closed (coming soon) while loading
  // or if the API is unreachable.
  const billingStatus = useQuery({
    queryKey: ['billing-status'],
    queryFn: () => subscriptionsApi.getBillingStatus(),
    staleTime: 60_000,
    retry: false,
  });
  const billingEnabled = billingStatus.data?.billing_enabled ?? false;
  const checkoutAvailable = billingEnabled && pricingAvailable;

  const selectTier = (tier: Exclude<PremiumTier, 'free'>) => {
    if (!isAuthenticated) {
      startLogin();
      return;
    }
    if (!checkoutAvailable) {
      showToast(pricingAvailable ? 'Pricing checkout is coming soon.' : 'Pricing is temporarily unavailable.', 'info');
      return;
    }
    setPickerTier(tier);
  };

  // Stripe return params
  useEffect(() => {
    if (searchParams.get('success') === 'true') {
      showToast('Checkout returned. Check your server plan for activation.', 'info');
      setSearchParams(pricingContext(searchParams), { replace: true });
    } else if (searchParams.get('canceled') === 'true') {
      showToast('Upgrade canceled. You can upgrade anytime!', 'info');
      setSearchParams(pricingContext(searchParams), { replace: true });
    }
  }, [searchParams, setSearchParams]);

  return (
    <div className="pricing-page">
      <PublicNav variant="observatory" />

      <main className="pricing-main">
        <section className="pricing-hero">
          <div className="pricing-hero__copy">
            <span className="pricing-kicker"><Gem aria-hidden="true" /> Choose your orbit</span>
            <h1>One community core. Four ways to power it.</h1>
            <p>
              Start with every essential system, then add capacity for creator alerts,
              community tools, and AI when your server is ready.
            </p>
            <div className="pricing-hero__meta" aria-label="Subscription details">
              <span>Per-server plans</span>
              <i />
              <span>Monthly or annual</span>
              <i />
              <span>{launchPromotionActive && billingInterval === 'monthly' ? 'Limited time only' : 'Free core included'}</span>
            </div>
          </div>
          <PricingOrbit interval={billingInterval} plans={displayTiers} />
        </section>

        {preselectGuildId && <Link className="setup-cta mb-3" to={returnToList ? `/server/${preselectGuildId}/${task}` : setupUrl(preselectGuildId,task)+(sections?'&sections='+sections:'')}>Return to {returnLabel}</Link>}
        <section className="pricing-control-deck" aria-label="Billing interval">
          <div>
            <span className="pricing-control-deck__label">Billing frequency</span>
            <strong>{billingInterval === 'monthly'
              ? launchPromotionActive
                ? `${launchPromotion?.percent_off}% off your first ${offerPeriod(launchPromotion?.duration_in_months)}`
                : 'Flexible monthly orbit'
              : 'Annual orbit · save up to 18%'}</strong>
          </div>
          <BillingToggle interval={billingInterval} onChange={setBillingInterval} />
          <span className={`pricing-billing-status${checkoutAvailable ? ' is-live' : ''}`}>
            <i />
            {checkoutAvailable ? 'Checkout online' : pricingAvailable ? 'Checkout coming soon' : 'Catalog unavailable'}
          </span>
        </section>

        <section className="pricing-credits-bridge" aria-labelledby="pricing-credits-title">
          <div className="pricing-credits-bridge__mark" aria-hidden="true"><Sparkles /></div>
          <div>
            <span>Prepaid AI capacity</span>
            <h2 id="pricing-credits-title">Keep the core free. Add AI Credits only when you need them.</h2>
            <p>One-time packs keep AI going after the included allowance runs out. Buy them for a server, or for yourself and choose which servers may use them.</p>
          </div>
          <Link to="/credits" className="pricing-credits-bridge__action">Open AI Credits <ArrowRight aria-hidden="true" /></Link>
        </section>

        <section className="pricing-plans" id="plans" aria-labelledby="pricing-plans-title">
          <div className="pricing-plans__heading">
            <div>
              <span>Plan trajectory</span>
              <h2 id="pricing-plans-title">Every tier keeps the same connected core.</h2>
            </div>
            <p>Every plan includes AI art. Plus adds custom server emotes. Pro adds memory, personalities, and ambient replies. Max raises AI limits.</p>
          </div>

          <div className="pricing-plan-track" aria-hidden="true">
            <span /><span /><span /><span />
          </div>
          <div className="pricing-plans-grid">
            {displayTiers.map((tier) => (
              <TierCard
                key={tier.tier}
                def={tier.tier === 'free' || checkoutAvailable
                  ? tier
                  : { ...tier, ctaNote: 'Checkout opens after billing launch' }}
                interval={billingInterval}
                onSelect={tier.tier === 'free' || !pricingAvailable ? undefined : () => selectTier(tier.tier as Exclude<PremiumTier, 'free'>)}
              />
            ))}
          </div>
        </section>

        <section className="pricing-partner" aria-labelledby="partner-title">
          <div>
            <h2 id="partner-title">Community Partner Program</h2>
            <p>Own a Discord server with 100+ members? Apply for one free month of Plus, Pro, or Max.
              We review every application.</p>
            <p>Free servers only. One trial per server. No card required or automatic renewal.</p>
          </div>
          <div className="partner-contact">
            <button className="partner-action" onClick={() => setApplying(true)}>Apply for a trial</button>
            <a href="mailto:support@acosmibot.com?subject=Community%20Partner%20Program&body=Discord%20server%20name%3A%20%0D%0AServer%20ID%3A%20%0D%0AMember%20count%3A%20">
              Email support <ArrowRight aria-hidden="true" />
            </a>
          </div>
          {applying && <Application close={() => setApplying(false)} />}
        </section>

        <PlanFinder key={context.toString()} task={task} capacity={capacity} />

        <section className="pricing-briefing" aria-labelledby="pricing-briefing-title">
          <div className="pricing-briefing__intro">
            <span>Signal briefing</span>
            <h2 id="pricing-briefing-title">Pick the pressure point you need to relieve.</h2>
            <p>Choose a plan based on the features you need and how often your members use them.</p>
          </div>
          <div className="pricing-briefing__signals">
            <PremiumNote icon={<Radio />} title="Creator growth" text="Plus expands Twitch, YouTube, and Kick tracking to five per platform and adds one X account. Pro and Max raise X tracking to three." />
            <PremiumNote icon={<ShieldCheck />} title="Community operations" text="Plus adds 7, 30, and 90-day analytics, configurable weekly recaps, Better Social Embeds reporting, and higher automation limits." />
            <PremiumNote icon={<Sparkles />} title="AI art and emotes" text="Plus, Pro, and Max include custom emotes. Generating one uses one image from your monthly allowance, or two with six or more reference pictures. Uploading a picture unchanged uses zero images." />
            <PremiumNote
              icon={<BarChart3 />}
              title="Billing control"
              text={checkoutAvailable
                ? "Subscriptions are billed per server through Stripe. Change plans, switch intervals, or cancel from your server's billing page. Billing questions go to support@acosmibot.com."
                : 'Checkout stays paused while billing configuration is finalized.'}
            />
          </div>
        </section>

        <section className="pricing-close">
          <div className="pricing-close__mark" aria-hidden="true">
            <span /><span />
            <img src="/images/acosmibot-logo.png" alt="" />
          </div>
          <div>
            <span>Not ready to upgrade?</span>
            <h2>Start free. Your community core is already online.</h2>
          </div>
          <a href="#plans">Compare plans <ArrowRight aria-hidden="true" /></a>
        </section>
      </main>

      {pickerTier && (
        <ServerPickerModal
          tier={pickerTier}
          interval={billingInterval}
                billingEnabled={checkoutAvailable}
                preselectGuildId={preselectGuildId}
                plans={displayTiers}
          onClose={() => {
            setPickerTier(null);
          }}
        />
      )}

      <SiteFooter />
    </div>
  );
};

const TierCard: React.FC<{
  def: TierCardDef;
  interval: BillingInterval;
  onSelect?: () => void;
}> = ({ def, interval, onSelect }) => {
  const hasLaunchOffer = interval === 'monthly' && Boolean(def.monthlyIntroPrice);
  const showFreeBanner = interval === 'monthly' && def.tier === 'free';
  const hasTierBanner = hasLaunchOffer || showFreeBanner;
  const cardRef = useRef<HTMLElement>(null);
  const [isLaunchSignalActive, setIsLaunchSignalActive] = useState(false);
  const price = (interval === 'annual' && def.annualPrice
    ? def.annualPrice
    : def.monthlyIntroPrice ?? def.monthlyPrice) ?? '—';
  const monthlyTotal = parsePriceAmount(def.monthlyPrice ?? '') * 12;
  const annualTotal = def.annualPrice ? parsePriceAmount(def.annualPrice) : 0;
  const annualSavings = annualTotal ? Math.round((1 - annualTotal / monthlyTotal) * 100) : 0;

  useEffect(() => {
    const card = cardRef.current;
    if (!hasLaunchOffer || !card) {
      setIsLaunchSignalActive(false);
      return undefined;
    }

    let isIntersecting = false;
    const updateAnimationState = () => {
      setIsLaunchSignalActive(isIntersecting && document.visibilityState === 'visible');
    };
    if (!('IntersectionObserver' in window)) {
      isIntersecting = true;
      updateAnimationState();
      return undefined;
    }
    const observer = new IntersectionObserver(([entry]) => {
      isIntersecting = entry.isIntersecting;
      updateAnimationState();
    }, { rootMargin: '80px 0px' });

    observer.observe(card);
    document.addEventListener('visibilitychange', updateAnimationState);

    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', updateAnimationState);
    };
  }, [hasLaunchOffer]);

  return (
  <article
    ref={cardRef}
    id={`plan-${def.tier}`}
    tabIndex={-1}
    aria-label={`${TIER_LABELS[def.tier]} plan`}
    className={`pricing-tier pricing-tier--${def.tier}${def.popular ? ' is-primary' : ''}${hasTierBanner ? ' has-tier-banner' : ''}${hasLaunchOffer ? ' has-launch-offer' : ''}${isLaunchSignalActive ? ' is-launch-visible' : ''}`}
  >
    {showFreeBanner && (
      <div className="pricing-tier__launch-signal pricing-tier__launch-signal--free">
        <span className="pricing-tier__launch-copy">
          <strong>Start for free</strong>
          <small>$0 forever</small>
        </span>
      </div>
    )}
    {hasLaunchOffer && def.tier !== 'free' && (
      <div className="pricing-tier__launch-signal">
        <span className="pricing-tier__launch-art" aria-hidden="true">
          <span className="pricing-tier__launch-thrust">
            <i />
            <i />
            <i />
          </span>
          <img src="/images/acosmibot-launch-rocket.png" alt="" />
        </span>
        <span className="pricing-tier__launch-copy">
          <strong>{def.launchOfferPercent}% off</strong>
          <span>Launch offer</span>
          <small>First {offerPeriod(def.launchOfferMonths)}</small>
        </span>
      </div>
    )}
    {def.popular && !hasLaunchOffer && (
      <span className="pricing-tier__recommendation">Recommended orbit</span>
    )}
    <div className="pricing-tier__art" aria-hidden="true">
      <PremiumTierIcon tier={def.tier} variant="illustration" size={def.tier === 'free' ? 112 : 168} />
    </div>
    <div className="pricing-tier__header">
      <div>
        <span className="pricing-tier__sequence">Orbit {String(TIERS.findIndex((tier) => tier.tier === def.tier) + 1).padStart(2, '0')}</span>
        <h3>{TIER_LABELS[def.tier]}</h3>
      </div>
    </div>

    <div className="pricing-tier__price">
      <div className="pricing-tier__price-main">
        <div className="pricing-tier__price-amount">
          <AnimatedPrice price={price} />
          <span>{def.tier === 'free' ? 'forever' : interval === 'annual' ? '/year' : '/month'}</span>
        </div>
        {hasLaunchOffer && (
          <small>
            First {offerPeriod(def.launchOfferMonths)}, then {def.monthlyPrice}/month
          </small>
        )}
      </div>
      {!hasLaunchOffer && interval === 'annual' && annualSavings > 0 && <em>Save {annualSavings}%</em>}
    </div>

    <div className="pricing-tier__fit">{def.fit}</div>
    <p className="pricing-tier__description">{def.description}</p>

    <ul className="pricing-tier__features">
      {def.features.map((f) => (
        <li key={f.text} className={f.disabled ? 'is-disabled' : undefined}>
          {f.disabled
            ? <X aria-hidden="true" />
            : <Check aria-hidden="true" />}
          <span>{f.text}</span>
        </li>
      ))}
    </ul>

    {onSelect ? (
      <>
        <button
          type="button"
          onClick={onSelect}
          className="pricing-tier__action"
        >
          {def.ctaLabel ?? 'Select Server'}
          <ArrowRight aria-hidden="true" />
        </button>
        {def.ctaNote && (
          <div className="pricing-tier__note">{def.ctaNote}</div>
        )}
      </>
    ) : (
      <>
        <a
          href={runtimeInviteUrl() ?? '#'} onClickCapture={e => { e.currentTarget.href = attributedInvite(runtimeInviteUrl() ?? '#'); }}
          aria-disabled={!runtimeInviteUrl() ? 'true' : undefined}
          target="_blank"
          rel="noopener noreferrer"
          className="pricing-tier__action"
          onClick={(event) => {
            if (!runtimeInviteUrl()) {
              event.preventDefault();
              return;
            }
            trackEvent('bot_invite_start', { source: 'pricing_free' });
          }}
        >
          Add bot to server
          <Bot aria-hidden="true" />
        </a>
        <div className="pricing-tier__note">{runtimeInviteUrl() ? 'Opens Discord authorization' : 'Disabled in test environment'}</div>
      </>
    )}
  </article>
  );
};

const AnimatedPrice: React.FC<{ price: string }> = ({ price }) => {
  const target = parsePriceAmount(price);
  const previous = useRef(target);
  const frame = useRef<number | null>(null);
  const [displayAmount, setDisplayAmount] = useState(target);

  useEffect(() => {
    const start = previous.current;
    const delta = target - start;
    const duration = 360;
    const startedAt = performance.now();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (frame.current !== null) {
      cancelAnimationFrame(frame.current);
    }

    if (reducedMotion) {
      previous.current = target;
      setDisplayAmount(target);
      return;
    }

    const tick = (now: number) => {
      const progress = Math.min((now - startedAt) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = start + delta * eased;
      setDisplayAmount(next);

      if (progress < 1) {
        frame.current = requestAnimationFrame(tick);
        return;
      }

      previous.current = target;
      setDisplayAmount(target);
      frame.current = null;
    };

    frame.current = requestAnimationFrame(tick);

    return () => {
      if (frame.current !== null) {
        cancelAnimationFrame(frame.current);
        frame.current = null;
      }
    };
  }, [target]);

  const settled = Math.abs(displayAmount - target) < 0.005;
  const label = settled ? price : `$${displayAmount.toFixed(2)}`;

  return (
    <span className="pricing-animated-price">
      {label}
    </span>
  );
};

const PremiumNote: React.FC<{ icon: React.ReactNode; title: string; text: string }> = ({ icon, title, text }) => (
  <article className="pricing-signal">
    <div className="pricing-signal__icon" aria-hidden="true">{icon}</div>
    <div>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  </article>
);

const PricingOrbit: React.FC<{ interval: BillingInterval; plans: TierCardDef[] }> = ({ interval, plans }) => (
  <div className="pricing-orbit" aria-label={`Four pricing tiers with ${interval} billing selected`}>
    <div className="pricing-orbit__rings" aria-hidden="true"><span /><span /><span /></div>
    <div className="pricing-orbit__core">
      <img src="/images/acosmibot-logo.png" alt="" />
      <span>Core</span>
    </div>
    {plans.map((tier, index) => (
      <div
        key={tier.tier}
        className={`pricing-orbit__station pricing-orbit__station--${tier.tier}`}
        style={{ '--station-index': index } as React.CSSProperties}
      >
        <i aria-hidden="true"><PremiumTierIcon tier={tier.tier} size={40} /></i>
        <span>{TIER_LABELS[tier.tier]}</span>
        <strong>{interval === 'annual' && tier.annualPrice
          ? tier.annualPrice
          : tier.monthlyIntroPrice ?? tier.monthlyPrice}</strong>
      </div>
    ))}
    <div className="pricing-orbit__readout" aria-hidden="true">
      <span>4 plans</span><i /> <span>1 connected core</span>
    </div>
  </div>
);

const BillingToggle: React.FC<{
  interval: BillingInterval;
  onChange: (interval: BillingInterval) => void;
}> = ({ interval, onChange }) => (
  <div className="pricing-toggle">
    {(['monthly', 'annual'] as const).map((option) => (
      <button
        key={option}
        type="button"
        onClick={() => onChange(option)}
        aria-pressed={interval === option}
      >
        {option}
      </button>
    ))}
  </div>
);

/** Pick which admin/owner server to upgrade (or manage). */
const ServerPickerModal: React.FC<{
  tier: Exclude<PremiumTier, 'free'>;
  interval: BillingInterval;
  billingEnabled: boolean;
  preselectGuildId: string | null;
  plans: TierCardDef[];
  onClose: () => void;
}> = ({ tier, interval, billingEnabled, preselectGuildId, plans, onClose }) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const continueButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [checkoutGuild, setCheckoutGuild] = useState<Guild | null>(null);

  const guildsQuery = useQuery({
    queryKey: ['guilds'],
    queryFn: () => guildApi.getGuilds(),
  });

  const manageable = (guildsQuery.data ?? []).filter(
    (g) => g.owner || g.permissions?.includes('administrator'),
  );

  const subQueries = useQueries({
    queries: manageable.map((g) => ({
      queryKey: ['guild', g.id, 'subscription'],
      queryFn: () => subscriptionsApi.getGuildSubscription(g.id),
      staleTime: 60_000,
      retry: false,
    })),
  });

  const navigate = useNavigate();
  const selectedPlan = plans.find((plan) => plan.tier === tier);
  const selectedPrice = interval === 'annual'
    ? selectedPlan?.annualPrice
    : selectedPlan?.monthlyIntroPrice ?? selectedPlan?.monthlyPrice;
  const selectedPlanHasLaunchOffer = interval === 'monthly' && Boolean(selectedPlan?.monthlyIntroPrice);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    const background = Array.from(document.querySelectorAll<HTMLElement>(
      '.pricing-page > main, .pricing-page > footer, .pricing-page > nav, .pricing-page > aside, .pricing-page > .public-nav__backdrop',
    ));
    background.forEach((element) => element.setAttribute('inert', ''));
    document.body.style.overflow = 'hidden';

    const getFocusable = () => Array.from(dialog.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ));
    const focusFrame = window.requestAnimationFrame(() => {
      getFocusable()[0]?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = getFocusable();
      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener('keydown', handleKeyDown);
      background.forEach((element) => element.removeAttribute('inert'));
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, []);

  useEffect(() => {
    if (!checkoutGuild) return;
    const focusFrame = window.requestAnimationFrame(() => continueButtonRef.current?.focus());
    return () => window.cancelAnimationFrame(focusFrame);
  }, [checkoutGuild]);

  const checkout = useMutation({
    mutationFn: (guild: Guild) => {
      trackEvent('begin_checkout', { plan: tier, interval, currency: 'usd' });
      const context = pricingContext(new URLSearchParams(window.location.search), guild.id);
      const suffix = context.size ? '&' + context.toString() : '';
      return subscriptionsApi.createCheckout({
        guild_id: guild.id,
        tier,
        interval,
        success_url: `${window.location.origin}/pricing?success=true${suffix}`,
        cancel_url: `${window.location.origin}/pricing?canceled=true${suffix}`,
      });
    },
    onSuccess: (data) => {
      if (data.checkout_url) {
        window.location.href = data.checkout_url;
        return;
      }
      showToast(data.message || 'Subscription updated.', 'success');
      onClose();
    },
    onError: (error) => {
      showToast(error instanceof Error ? error.message : 'Could not start checkout.', 'error');
    },
  });

  const upgrade = (guild: Guild) => {
    if (!billingEnabled) {
      showToast('Pricing checkout is coming soon.', 'info');
      return;
    }
    setCheckoutGuild(guild);
  };

  // Guilds that already pay go to the billing page, which previews the
  // prorated amount and confirms before changing anything.
  const manage = (guild: Guild) => {
    navigate(`/server/${guild.id}/billing`);
  };

  return (
    <div
      className="pricing-dialog-backdrop"
      onClick={onClose}
      role="presentation"
    >
      <div
        ref={dialogRef}
        className="pricing-dialog"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pricing-server-picker-title"
        aria-describedby="pricing-server-picker-description"
        tabIndex={-1}
      >
        <div className="pricing-dialog__header">
          <div className="pricing-dialog__title">
            <span><Radio aria-hidden="true" /> Server uplink</span>
            <h3 id="pricing-server-picker-title">
              {checkoutGuild
                ? 'Confirm your server and plan'
                : `Select a server to upgrade to ${TIER_LABELS[tier]}`}
            </h3>
            <p id="pricing-server-picker-description">
              {checkoutGuild
                ? 'This subscription applies only to the Discord server shown below.'
                : 'Choose a server where you are the owner or have administrator permission.'}
            </p>
          </div>
          <button type="button" className="pricing-dialog__close" onClick={onClose} aria-label="Close server picker">
            <X aria-hidden="true" />
          </button>
        </div>

        {checkoutGuild ? (
          <div className="pricing-checkout-confirmation">
            <div className="pricing-checkout-confirmation__server">
              <div
                className="pricing-server__avatar"
                style={{
                  backgroundImage: checkoutGuild.icon
                    ? `url(https://cdn.discordapp.com/icons/${checkoutGuild.id}/${checkoutGuild.icon}.png?size=128)`
                    : 'none',
                }}
              >
                {!checkoutGuild.icon && checkoutGuild.name.charAt(0).toUpperCase()}
              </div>
              <div className="pricing-server__copy">
                <span>Discord server</span>
                <strong>{checkoutGuild.name}</strong>
              </div>
              <ShieldCheck aria-hidden="true" />
            </div>

            <dl className="pricing-checkout-confirmation__plan">
              <div>
                <dt>Plan</dt>
                <dd>Acosmibot {TIER_LABELS[tier]}</dd>
              </div>
              <div>
                <dt>Billing</dt>
                <dd>{interval === 'annual' ? 'Annual' : 'Monthly'}</dd>
              </div>
              <div>
                <dt>Price</dt>
                <dd>{selectedPrice ?? '—'}{interval === 'annual' ? '/year' : '/month'}</dd>
              </div>
              {selectedPlanHasLaunchOffer && (
                <div>
                  <dt>Launch offer</dt>
                  <dd>
                    First {offerPeriod(selectedPlan?.launchOfferMonths)}, then {selectedPlan?.monthlyPrice}/month
                  </dd>
                </div>
              )}
            </dl>

            <p className="pricing-checkout-confirmation__note">
              Stripe will securely collect payment. The selected server is also attached to the
              Checkout Session for automatic activation.
            </p>

            <div className="pricing-checkout-confirmation__actions">
              <button
                type="button"
                className="pricing-server__action pricing-server__action--quiet"
                onClick={() => setCheckoutGuild(null)}
                disabled={checkout.isPending}
              >
                Back
              </button>
              <button
                ref={continueButtonRef}
                type="button"
                className="pricing-server__action"
                onClick={() => checkout.mutate(checkoutGuild)}
                disabled={checkout.isPending}
                aria-busy={checkout.isPending}
              >
                {checkout.isPending ? 'Opening Stripe…' : 'Continue to Stripe'}
              </button>
            </div>
          </div>
        ) : (
          <>
            {guildsQuery.isLoading && (
              <p className="pricing-dialog__state">Scanning your servers…</p>
            )}
            {guildsQuery.isError && (
              <p className="pricing-dialog__state is-error">Failed to load servers. Close this window and try again.</p>
            )}
            {guildsQuery.isSuccess && manageable.length === 0 && (
              <p className="pricing-dialog__state">
                No servers found where you have admin permissions.
              </p>
            )}

            <div className="pricing-server-list">
              {manageable.map((g, i) => {
                const sub = subQueries[i]?.data;
                const guildTier = (sub?.tier ?? 'free') as PremiumTier;
                const isComplimentary = Boolean(sub?.entitlement?.complimentary);
                const hasPremium = guildTier !== 'free';
                const highlight = g.id === preselectGuildId;

                return (
                  <div
                    key={g.id}
                    className={`pricing-server${highlight ? ' is-highlighted' : ''}`}
                  >
                    <div
                      className="pricing-server__avatar"
                      style={{ backgroundImage: g.icon ? `url(https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=128)` : 'none' }}
                    >
                      {!g.icon && g.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="pricing-server__copy">
                      <strong>{g.name}</strong>
                      <span>
                        {(g.member_count ?? 0).toLocaleString()} members
                        <TierBadge tier={guildTier} complimentary={isComplimentary} />
                      </span>
                    </div>
                    {!hasPremium ? (
                      <button
                        type="button"
                        onClick={() => upgrade(g)}
                        className="pricing-server__action"
                      >
                        {!billingEnabled ? 'Coming Soon' : `Upgrade to ${TIER_LABELS[tier]}`}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => manage(g)}
                        className="pricing-server__action pricing-server__action--quiet"
                      >
                        {isComplimentary ? 'View Access' : 'Manage Billing'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

const TierBadge: React.FC<{ tier: PremiumTier; complimentary?: boolean }> = ({ tier, complimentary = false }) => {
  return (
    <span className={`pricing-tier-badge pricing-tier-badge--${tier}`}>
      <PremiumTierIcon tier={tier} size={16} />
      {complimentary ? `Complimentary ${TIER_LABELS[tier]}` : TIER_LABELS[tier]}
    </span>
  );
};

export default PricingPage;
