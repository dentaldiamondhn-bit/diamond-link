export const SUPABASE_MAX_ROWS = 1000;

export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => Promise<T[]>,
  pageSize = SUPABASE_MAX_ROWS,
): Promise<T[]> {
  const allRows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const page = await fetchPage(from, from + pageSize - 1);
    allRows.push(...page);
    if (page.length < pageSize) {
      return allRows;
    }
  }
}
