/**
 * Public quotes page, `/t/:login/quotes` (§11.1, §12.8). Reads
 * `GET /public/:login/quotes` (no session). Quote text is rendered as plain text.
 */
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LoadFailed, LoadingSpinner } from '@/components/ui';
import { publicKey } from '../shared/queryKeys';
import { twitchRetry } from '../shared/api';
import { EmptyState, Pager, Panel, SearchField, When } from '../shared/ui';
import { publicQuotesApi } from './api';
import { QUOTE_LIMITS, quoteQuery } from './model';
import './stream-tools.css';

export const PublicQuotesPage: React.FC<{ login: string }> = ({ login }) => {
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);

  const query = useQuery({
    queryKey: publicKey(login, 'quotes', search, page),
    queryFn: () => publicQuotesApi.list(login, quoteQuery(search, page)),
    retry: twitchRetry,
    placeholderData: (previous) => previous,
  });

  if (query.isLoadingError) {
    return (
      <LoadFailed
        title="Quotes didn't load"
        message={`${query.error instanceof Error ? query.error.message : 'Something went wrong.'} Try again in a moment.`}
        onRetry={() => query.refetch()}
      />
    );
  }
  if (query.isPending) return <LoadingSpinner />;

  const { items, total } = query.data;

  return (
    <section aria-labelledby="tw-public-quotes-title" className="tw-stack">
      <h2 id="tw-public-quotes-title" className="tw-section-title">Quotes</h2>
      <form
        className="tw-toolbar"
        role="search"
        onSubmit={(event) => { event.preventDefault(); setSearch(searchText.trim()); setPage(0); }}
      >
        <SearchField label="Search the quotes" value={searchText} onChange={setSearchText} maxLength={QUOTE_LIMITS.searchMax} />
        <button type="submit" className="btn">Search</button>
        {search && <button type="button" className="btn" onClick={() => { setSearchText(''); setSearch(''); setPage(0); }}>Clear</button>}
      </form>
      {items.length === 0 ? (
        <EmptyState
          title={search ? 'No quotes match' : 'No quotes yet'}
          description={search ? 'Try fewer or different words.' : 'Quotes appear here once the channel has added some.'}
        />
      ) : (
        <Panel>
          <ul className="tw-st-quotes" aria-live="polite">
            {items.map((quote) => (
              <li key={quote.number}>
                <span className="tw-st-quotes__number">#{quote.number}</span>
                <div>
                  <blockquote>“{quote.text}”</blockquote>
                  <small>
                    {[quote.quoted_name, quote.category_name].filter(Boolean).join(', ')}
                    {(quote.quoted_name || quote.category_name) && quote.created_at ? ', ' : ''}
                    <When value={quote.created_at} />
                  </small>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {total > QUOTE_LIMITS.pageSize && items.length > 0 && (
        <Pager page={page} pageSize={QUOTE_LIMITS.pageSize} shown={items.length} total={total} onPage={setPage} />
      )}
    </section>
  );
};
