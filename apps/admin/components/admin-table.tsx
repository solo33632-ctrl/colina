import type { ReactNode } from 'react';

// One table description per list: which column to render, what its header
// says, and how the cell is laid out. The row shape is opaque to the table, so
// every content type shares the same markup and only passes its own columns.
export type AdminTableColumn<Row> = {
  key: string;
  /** Text for most lists; an element when the header holds a control. */
  header: ReactNode;
  /** Applied to both the header cell and the body cells. */
  className?: string;
  render: (row: Row) => ReactNode;
};

export type AdminTableProps<Row> = {
  /** Accessible name for the table; the page passes its own heading. */
  label: string;
  columns: AdminTableColumn<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
};

// Table-style list used by every content list in the admin. Narrow screens
// keep the first and last columns and drop the secondary one, so the list
// stays readable at 390px without a horizontal scrollbar.
export function AdminTable<Row>({
  label,
  columns,
  rows,
  rowKey,
}: AdminTableProps<Row>) {
  return (
    <div className="mt-6 overflow-x-auto rounded-card border border-stone-200/80 bg-white shadow-card">
      <table aria-label={label} className="w-full text-start text-sm">
        <thead>
          <tr className="border-b border-stone-200/80 bg-stone-50/80 text-[11px] uppercase tracking-[0.12em] text-stone-500 rtl:tracking-normal">
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={['px-4 py-3.5 font-semibold', column.className ?? '']
                  .filter(Boolean)
                  .join(' ')}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              className="h-14 border-b border-stone-100 transition-colors last:border-b-0 hover:bg-stone-50/70"
            >
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={['px-4 py-3 align-middle', column.className ?? '']
                    .filter(Boolean)
                    .join(' ')}
                >
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
