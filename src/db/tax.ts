import { TAX_STATUSES } from './schema.js';

// TAX_STATUSES lives in schema.ts. See the note there.
export { TAX_STATUSES };
export type TaxStatus = (typeof TAX_STATUSES)[number];

export const TAX_STATUS_LABELS: Record<TaxStatus, string> = {
  taxable: '计税',
  exempt: '免税',
  tax: '税',
};

export function isTaxStatus(value: unknown): value is TaxStatus {
  return TAX_STATUSES.includes(value as TaxStatus);
}
