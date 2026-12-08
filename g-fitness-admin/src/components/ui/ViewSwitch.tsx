import { LayoutGrid, List, Table2, type LucideIcon } from 'lucide-react';

/** How a library page lays out its items (owner, 2026-12-08): List, Tiles or Details, like a file browser. */
export type LibraryView = 'list' | 'tiles' | 'details';

const VIEWS: [LibraryView, string, LucideIcon][] = [['list', 'List', List], ['tiles', 'Tiles', LayoutGrid], ['details', 'Details', Table2]];

/** Three buttons in the house tab style; lives inside an `.att` page. */
export default function ViewSwitch({ value, onChange }: { value: LibraryView; onChange: (v: LibraryView) => void }) {
  return (
    <nav className="a-tabs" aria-label="View" data-view-switch>
      {VIEWS.map(([k, words, Icon]) => (
        <button key={k} type="button" className={value === k ? 'on' : ''} aria-pressed={value === k} onClick={() => onChange(k)} data-view={k}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Icon size={14} />{words}</button>
      ))}
    </nav>
  );
}
