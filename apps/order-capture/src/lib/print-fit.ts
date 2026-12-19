// How a report table is laid out on paper so it comes on ONE A4 page whenever it can still be read (owner, 2026-12-19:
// Customer Balances with 199 customers printed on many pages). Pure: lines in, pages of columns out.
//
// - up to ~75 lines: one full-width table, text as large as fits;
// - more: the table runs on in a second column beside the first (only tables narrow enough for half a page), small text;
// - more than about 220 lines (two columns), or 110 (one column): further pages, the text never gets smaller than MIN_ROW.

/** height left for the table on an A4 portrait page with 8 mm margins, after the title lines (mm) */
const TABLE_MM = 258;
const MAX_ROW = 6;
/** one full-width column is kept while its rows are at least this high */
const COMFORT_ROW = 3.4;
/** the smallest row (text about 5.5 pt) */
const MIN_ROW = 2.3;
/** the row height used when it can't be one page anyway */
const MULTI_ROW = 3.4;

export type PrintLayout<T> = { rowMm: number; columns: 1 | 2; /** pages → columns → lines */ pages: T[][][] };

export function fitToPage<T>(lines: T[], canSplit: boolean): PrintLayout<T> {
  // every column starts with its own heading line
  const rowFor = (cols: number) => Math.min(MAX_ROW, TABLE_MM / (Math.ceil(lines.length / cols) + 1));
  const one = rowFor(1);
  if (one >= COMFORT_ROW || (!canSplit && one >= MIN_ROW)) return { rowMm: one, columns: 1, pages: [[lines]] };
  const columns = canSplit ? 2 : 1;
  const two = rowFor(columns);
  const rowMm = two >= MIN_ROW ? two : MULTI_ROW;
  const per = two >= MIN_ROW ? Math.ceil(lines.length / columns) : Math.floor(TABLE_MM / MULTI_ROW) - 1;
  const pages: T[][][] = [];
  for (let i = 0; i < lines.length; i += per * columns) {
    const page = [lines.slice(i, i + per)];
    if (columns === 2) page.push(lines.slice(i + per, i + 2 * per));
    pages.push(page);
  }
  return { rowMm, columns, pages };
}
