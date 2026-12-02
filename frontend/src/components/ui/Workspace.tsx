import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

export function SectionTabs({
  label,
  path,
  active,
  items,
}: {
  label: string;
  path: string;
  active: string;
  items: readonly (readonly [string, string])[];
}) {
  const nav = useRef<HTMLElement>(null);

  useEffect(() => {
    const strip = nav.current;
    const link = strip?.querySelector('[aria-current="page"]');
    if (!strip || !link) return;

    function reveal() {
      if (!strip || !link || strip.scrollWidth <= strip.clientWidth) return;
      const viewport = strip.getBoundingClientRect();
      const item = link.getBoundingClientRect();
      if (item.left < viewport.left || item.right > viewport.right) {
        strip.scrollLeft += item.left - viewport.left - (strip.clientWidth - item.width) / 2;
      }
    }

    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [active]);

  return (
    <nav ref={nav} className="section-tabs" aria-label={label}>
      {items.map(([id, title]) => (
        <Link
          key={id}
          to={id === items[0][0] ? path : `${path}?section=${id}`}
          aria-current={active === id ? 'page' : undefined}
        >
          {title}
        </Link>
      ))}
    </nav>
  );
}

export function Badge({ status, children }: { status: string; children: ReactNode }) {
  return (
    <span className="status-badge" data-status={status}>
      {children}
    </span>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="empty-state">{children}</div>;
}

export function Table({
  label,
  headers,
  children,
}: {
  label: string;
  headers: string[];
  children: ReactNode;
}) {
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label={label}>
      <table className="data-table" role="table" aria-label={label}>
        <thead role="rowgroup">
          <tr role="row">
            {headers.map((header) => (
              <th key={header} scope="col" role="columnheader">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">{children}</tbody>
      </table>
    </div>
  );
}

export function TableCell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <td role="cell">
      <span className="table-cell-label" aria-hidden="true">
        {label}
      </span>
      <div className="table-cell-value">{children}</div>
    </td>
  );
}
