import { useState } from 'react';
import { recentEntryIndices } from '@/src/autofill/entryRecency';

type DatedRow = { rowId: string; startDate: string; isCurrent?: boolean };

const entryOrder = (rows: DatedRow[]) =>
  new Map(recentEntryIndices(rows).map((index, rank) => [rows[index].rowId, rank]));

/** Sort cards using saved dates while keeping profile indices stable. */
export function useSavedEntryOrder<Row extends DatedRow>(entries: Row[]) {
  const [savedOrder, setSavedOrder] = useState(() => entryOrder(entries));
  const orderedEntries = entries
    .map((row, index) => ({ row, index, rank: savedOrder.get(row.rowId) ?? savedOrder.size }))
    .sort((a, b) => a.rank - b.rank);

  return {
    orderedEntries,
    recordSavedOrder: () => setSavedOrder(entryOrder(entries)),
  };
}
