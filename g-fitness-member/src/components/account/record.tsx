import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from '@phosphor-icons/react';
import '../../pages/profile-record.css';

/** The Profile record's parts, shared by Profile and the account pages it links to. */
export type RecordAction = { label: string; to?: string; onClick?: () => void };

function ActionLink({ a, size, className }: { a: RecordAction; size: number; className?: string }) {
  const body = (
    <>
      {a.label}
      {a.to && <ArrowUpRight size={size} aria-hidden />}
    </>
  );
  return a.to ? <Link className={className} to={a.to}>{body}</Link> : <button type="button" className={className} onClick={a.onClick}>{body}</button>;
}

export function RecordRow({
  label,
  value,
  note,
  actions = [],
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  actions?: RecordAction[];
}) {
  return (
    <div className="pr-row">
      <dt>{label}</dt>
      <dd>
        <span className="pr-value">
          {value ?? 'Not recorded'}
          {note && <small>{note}</small>}
        </span>
        {actions.length > 0 && (
          <span className="pr-actions">
            {actions.map((a) => (
              <ActionLink key={a.label} a={a} size={12} />
            ))}
          </span>
        )}
      </dd>
    </div>
  );
}

export function RecordSection({
  id,
  number,
  title,
  action,
  children,
  hidden = false,
}: {
  id: string;
  number: string;
  title: string;
  action?: RecordAction;
  children: ReactNode;
  hidden?: boolean;
}) {
  if (hidden) return null;
  return (
    <section className="pr-section" aria-labelledby={`pr-${id}-title`} id={`pr-${id}`}>
      <div className="pr-section-head">
        <h2 id={`pr-${id}-title`} tabIndex={-1}>
          <span>Section {number}</span>
          {title}
        </h2>
        {action && <ActionLink className="pr-link" a={action} size={13} />}
      </div>
      {children}
    </section>
  );
}

/** The plain document head an account page opens with: kind, title, one line of why. */
export function RecordHead({ kind, title, children }: { kind: string; title: string; children?: ReactNode }) {
  return (
    <header className="pr-head pr-head-ruled">
      <p className="pr-kind">{kind}</p>
      <h2 id="pr-doc-title" className="pr-title">{title}</h2>
      {children && <p className="pr-intro">{children}</p>}
    </header>
  );
}
