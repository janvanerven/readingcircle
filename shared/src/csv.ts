/** Reads a CSV text like `parseCsvRows`, into one record per data row, keyed by lower-cased header name. */
export function parseCsv(text: string): Record<string, string>[] {
  const [header, ...data] = parseCsvRows(text);
  if (!header) return [];
  const names = header.map(h => h.toLowerCase());
  return data.map(values => Object.fromEntries(names.map((name, i) => [name, values[i] ?? ''])));
}

/**
 * Minimal RFC 4180 CSV parser. The delimiter (`,`, `;` or a tab, as in cells pasted from a spreadsheet) is detected from the first line.
 * Returns the cells of every row that is not blank.
 */
export function parseCsvRows(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(input);

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const endField = () => {
    row.push(field.trim());
    field = '';
  };
  const endRow = () => {
    endField();
    if (row.some(v => v !== '')) rows.push(row);
    row = [];
  };

  for (let i = 0; i < input.length; i++) {
    const char = input[i]!;
    if (inQuotes) {
      if (char !== '"') {
        field += char;
      } else if (input[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        inQuotes = false;
      }
    } else if (char === '"' && field.trim() === '') {
      inQuotes = true;
    } else if (char === delimiter) {
      endField();
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[i + 1] === '\n') i++;
      endRow();
    } else {
      field += char;
    }
  }
  endRow();
  return rows;
}

function detectDelimiter(input: string): ',' | ';' | '\t' {
  let tabs = 0;
  let commas = 0;
  let semicolons = 0;
  let inQuotes = false;
  for (const char of input.trimStart()) {
    if (char === '"') inQuotes = !inQuotes;
    else if (inQuotes) continue;
    else if (char === '\n' || char === '\r') break;
    else if (char === '\t') tabs++;
    else if (char === ',') commas++;
    else if (char === ';') semicolons++;
  }
  if (tabs > commas && tabs > semicolons) return '\t';
  return semicolons > commas ? ';' : ',';
}
