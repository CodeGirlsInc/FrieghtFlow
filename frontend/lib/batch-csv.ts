import type { CreateShipmentPayload } from '../types/shipment.types';

export const CSV_HEADER = 'origin,destination,cargoDescription,weightKg,price,currency';
export const CSV_TEMPLATE = `${CSV_HEADER}\n"Lagos, Nigeria","Abuja, Nigeria",Palletised electronics,500,1500,USD\n`;

/** Splits one CSV line, honouring double-quoted fields. */
function splitLine(line: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (ch === ',' && !quoted) {
      cells.push(cell.trim());
      cell = '';
    } else {
      cell += ch;
    }
  }
  cells.push(cell.trim());
  return cells;
}

export interface BatchRow {
  payload: CreateShipmentPayload;
  errors: string[];
}

export function parseBatchCsv(text: string): BatchRow[] {
  const [header, ...lines] = text.split(/\r?\n/).filter((l) => l.trim());
  if (header?.replace(/\s/g, '') !== CSV_HEADER) throw new Error(`The header row must be: ${CSV_HEADER}`);
  if (lines.length > 50) throw new Error('A batch holds at most 50 shipments.');

  return lines.map((line) => {
    const [origin = '', destination = '', cargoDescription = '', weight, price, currency] = splitLine(line);
    const weightKg = Number(weight);
    const amount = Number(price);
    const errors: string[] = [];
    if (!origin) errors.push('Origin is required');
    if (!destination) errors.push('Destination is required');
    if (cargoDescription.length < 10) errors.push('Cargo description needs at least 10 characters');
    if (!(weightKg > 0)) errors.push('Weight must be positive');
    if (!(amount >= 0.01 && amount <= 1_000_000)) errors.push('Price must be between 0.01 and 1,000,000');
    return {
      payload: { origin, destination, cargoDescription, weightKg, price: amount, currency: currency || 'USD' },
      errors,
    };
  });
}
