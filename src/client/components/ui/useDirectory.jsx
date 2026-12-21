import React, { useState } from 'react';

const pageSize = 20;

export function useDirectory(records, scope, name, describe) {
  const [search, setSearch] = useState('');
  const [position, setPosition] = useState({ scope, page: 1 });
  const query = search.trim().toLowerCase();
  const matches = query ? records.filter(item => describe(item).toLowerCase().includes(query)) : records;
  const count = Math.max(1, Math.ceil(matches.length / pageSize));
  const page = position.scope === scope ? Math.min(position.page, count) : 1;
  const go = next => setPosition({ scope, page: next });
  const button = 'rounded-lg border bg-white px-3 py-2 disabled:opacity-50';
  const controls = (
    <div className="my-4 flex flex-wrap items-center gap-3 text-xs text-slate-700">
      <input type="search" className="min-w-0 flex-1 rounded-lg border p-2" placeholder={'Search ' + name}
        aria-label={'Search ' + name} value={search}
        onChange={event => { setSearch(event.target.value); go(1); }} />
      <span role="status">{matches.length} results · Page {page} of {count}</span>
      {count > 1 && <>
        <button type="button" className={button} disabled={page === 1} onClick={() => go(page - 1)}>Previous</button>
        <button type="button" className={button} disabled={page === count} onClick={() => go(page + 1)}>Next</button>
      </>}
    </div>
  );
  return { controls, rows: matches.slice((page - 1) * pageSize, page * pageSize) };
}
