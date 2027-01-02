import { useState } from 'react';
import { Search } from 'lucide-react';

/** Top-bar search over vendor pages and the vendor's properties. */
export default function VendorSearch({ pages, properties, propertyId, onPage, onProperty, className }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const text = query.trim().toLowerCase();
  const results = text ? [
    ...properties.map((p) => ({ key: p.id || p._id, label: p.hotelName || p.name || 'Property', hint: 'Property', run: () => onProperty(p.id || p._id) })),
    ...pages.map((p) => ({ key: p.to, label: p.label, hint: p.group, run: () => onPage(p.to) })),
    ...(propertyId ? [{ key: 'all', label: 'All properties', hint: 'Clear property filter', run: () => onProperty('') }] : []),
  ].filter((item) => `${item.label} ${item.hint}`.toLowerCase().includes(text)).slice(0, 8) : [];
  const selected = properties.find((p) => (p.id || p._id) === propertyId);

  const choose = (item) => {
    setQuery('');
    item.run();
  };
  const onKeyDown = (event) => {
    if (event.key === 'Escape') setQuery('');
    if (!results.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((i) => (i + (event.key === 'ArrowDown' ? 1 : results.length - 1)) % results.length);
    }
    if (event.key === 'Enter') choose(results[active] || results[0]);
  };

  return (
    <div className={className} style={{ position: 'relative', width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 40, padding: '0 12px', border: '1px solid #e2e8f0', borderRadius: 10, background: '#fff', color: '#728094' }}>
        <Search size={16} />
        <input
          type="search"
          aria-label="Search pages and properties"
          placeholder={selected ? `Showing: ${selected.hotelName || selected.name}` : 'Search pages or properties…'}
          value={query}
          onChange={(event) => { setQuery(event.target.value); setActive(0); }}
          onKeyDown={onKeyDown}
          onBlur={() => setQuery('')}
          style={{ flex: 1, minWidth: 0, border: 0, outline: 'none', background: 'transparent', fontSize: 13 }}
        />
      </div>
      {text && (
        <ul style={{ position: 'absolute', top: 44, left: 0, right: 0, zIndex: 60, margin: 0, padding: 4, listStyle: 'none', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, boxShadow: '0 8px 24px rgba(16,42,67,.14)', maxHeight: 340, overflowY: 'auto' }}>
          {results.map((item, i) => (
            <li key={item.key}>
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(item)}
                style={{ display: 'flex', justifyContent: 'space-between', gap: 12, width: '100%', padding: '8px 10px', border: 0, borderRadius: 8, cursor: 'pointer', textAlign: 'left', fontSize: 13, color: '#102a43', background: i === active ? '#f1f5f9' : 'transparent' }}
              >
                <span>{item.label}</span><small style={{ color: '#728094' }}>{item.hint}</small>
              </button>
            </li>
          ))}
          {!results.length && <li style={{ padding: '8px 10px', fontSize: 13, color: '#728094' }}>No results</li>}
        </ul>
      )}
    </div>
  );
}