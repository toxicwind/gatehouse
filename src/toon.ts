/**
 * Gatehouse TOON Engine (Token-Oriented Object Notation)
 * Compact tabular serialization for homogeneous LLM tool schemas and records.
 * Zero external dependencies.
 */

export const TOON_HEADER_PREFIX = '[mcpproxy:toon/v1]';

export interface ToonSavingsResult {
  jsonBytes: number;
  toonBytes: number;
  bytesSaved: number;
  percentReduction: number;
  isToon: boolean;
  toon: boolean;
}

export class TOON {
  /**
   * Escape an individual cell value for TOON CSV-like line format.
   */
  public static escapeCell(value: unknown): string {
    if (value === null || value === undefined) {
      return 'null';
    }

    if (typeof value === 'boolean' || typeof value === 'number') {
      return String(value);
    }

    if (typeof value === 'object') {
      const jsonStr = JSON.stringify(value);
      return `"${jsonStr.replace(/"/g, '""')}"`;
    }

    const str = String(value);
    if (str.includes(',') || str.includes('\n') || str.includes('\r') || str.includes('"') || str.startsWith(' ') || str.endsWith(' ')) {
      return `"${str.replace(/"/g, '""')}"`;
    }

    return str;
  }

  /**
   * Unescape a single cell string.
   */
  public static unescapeCell(cellStr: string): unknown {
    const trimmed = cellStr.trim();

    if (trimmed === 'null') return null;
    if (trimmed === 'true') return true;
    if (trimmed === 'false') return false;

    // Check if numeric (integer, float, or scientific notation)
    if (/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(trimmed)) {
      const num = Number(trimmed);
      if (!Number.isNaN(num)) {
        return num;
      }
    }

    let raw = cellStr;
    if (raw.startsWith('"') && raw.endsWith('"')) {
      raw = raw.slice(1, -1).replace(/""/g, '"');
      if ((raw.startsWith('{') && raw.endsWith('}')) || (raw.startsWith('[') && raw.endsWith(']'))) {
        try {
          return JSON.parse(raw);
        } catch {
          return raw;
        }
      }
    }

    return raw;
  }

  /**
   * Parse multiline CSV-style rows respecting quoted fields and multiline strings.
   */
  public static parseRows(text: string): string[][] {
    const rows: string[][] = [];
    let currRow: string[] = [];
    let currCell: string[] = [];
    let inQuotes = false;
    let i = 0;
    const n = text.length;

    while (i < n) {
      const c = text[i];
      if (c === '"') {
        if (inQuotes && i + 1 < n && text[i + 1] === '"') {
          currCell.push('"');
          i += 2;
          continue;
        }
        inQuotes = !inQuotes;
        currCell.push(c);
        i++;
      } else if (c === ',' && !inQuotes) {
        currRow.push(currCell.join(''));
        currCell = [];
        i++;
      } else if ((c === '\n' || c === '\r') && !inQuotes) {
        if (c === '\r' && i + 1 < n && text[i + 1] === '\n') {
          i++;
        }
        currRow.push(currCell.join(''));
        if (currRow.some(cell => cell !== '')) {
          rows.push(currRow);
        }
        currRow = [];
        currCell = [];
        i++;
      } else {
        currCell.push(c);
        i++;
      }
    }

    if (currCell.length > 0 || currRow.length > 0) {
      currRow.push(currCell.join(''));
      if (currRow.some(cell => cell !== '')) {
        rows.push(currRow);
      }
    }

    return rows;
  }

  /**
   * Determine if an array of objects is homogeneous (uniform keys).
   */
  public static isUniformArray(data: unknown): data is Record<string, unknown>[] {
    if (!Array.isArray(data) || data.length === 0) {
      return false;
    }

    if (!data.every(item => item !== null && typeof item === 'object' && !Array.isArray(item))) {
      return false;
    }

    const firstKeys = Object.keys(data[0]).sort();
    if (firstKeys.length === 0) return false;

    const firstKeyStr = firstKeys.join('\0');
    for (let i = 1; i < data.length; i++) {
      const itemKeys = Object.keys(data[i]).sort().join('\0');
      if (itemKeys !== firstKeyStr) {
        return false;
      }
    }

    return true;
  }

  /**
   * Encode data into TOON.
   * If data is not a uniform array of objects, falls back to standard JSON.
   */
  public static encode(data: unknown, options: { minItems?: number } = {}): string {
    const minItems = options.minItems ?? 1;

    if (!TOON.isUniformArray(data) || data.length < minItems) {
      return JSON.stringify(data, null, 2);
    }

    const keys = Object.keys(data[0]);
    const header = `${TOON_HEADER_PREFIX}\n[${data.length}]{${keys.join(',')}}:`;

    const rows: string[] = [];
    for (const item of data) {
      const row = keys.map(k => TOON.escapeCell(item[k])).join(',');
      rows.push(row);
    }

    return `${header}\n${rows.join('\n')}`;
  }

  /**
   * Decode TOON string or fallback JSON into original structure.
   */
  public static decode(input: string): unknown {
    if (!input || typeof input !== 'string') {
      return input;
    }

    const trimmed = input.trim();

    if (!trimmed.includes(TOON_HEADER_PREFIX) && !trimmed.startsWith('[')) {
      try {
        return JSON.parse(input);
      } catch {
        return input;
      }
    }

    let payload = trimmed;
    if (payload.startsWith(TOON_HEADER_PREFIX)) {
      payload = payload.slice(TOON_HEADER_PREFIX.length).trim();
    }

    const headerMatch = payload.match(/^\[(\d+)\]\{([^}]+)\}:(?:\r?\n)?([\s\S]*)$/);
    if (!headerMatch) {
      try {
        return JSON.parse(input);
      } catch {
        return input;
      }
    }

    const keys = headerMatch[2].split(',').map(k => k.trim());
    const body = headerMatch[3];

    if (!body || body.trim().length === 0) {
      return [];
    }

    const rows = TOON.parseRows(body);
    const result: Record<string, unknown>[] = [];

    for (const cells of rows) {
      const obj: Record<string, unknown> = {};
      for (let j = 0; j < keys.length; j++) {
        const key = keys[j];
        const cellRaw = cells[j] ?? '';
        obj[key] = TOON.unescapeCell(cellRaw);
      }
      result.push(obj);
    }

    return result;
  }

  /**
   * Calculate byte and token savings between JSON and TOON.
   */
  public static savings(data: unknown): ToonSavingsResult {
    const jsonStr = JSON.stringify(data);
    const toonStr = TOON.encode(data);

    const jsonBytes = Buffer.byteLength(jsonStr, 'utf-8');
    const toonBytes = Buffer.byteLength(toonStr, 'utf-8');
    const isToon = toonStr.startsWith(TOON_HEADER_PREFIX);

    const bytesSaved = isToon ? jsonBytes - toonBytes : 0;
    const percentReduction = isToon && jsonBytes > 0
      ? ((jsonBytes - toonBytes) / jsonBytes) * 100
      : 0;

    return {
      jsonBytes,
      toonBytes: isToon ? toonBytes : jsonBytes,
      bytesSaved: Math.max(0, bytesSaved),
      percentReduction: Math.max(0, percentReduction),
      isToon,
      toon: isToon && percentReduction > 0,
    };
  }
}
