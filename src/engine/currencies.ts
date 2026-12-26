import type { CurrencyCode, CurrencySymbol } from '../types/ledger';

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  name: string;
  decimals: 0 | 2 | 3;
  keywords?: string;
}

/**
 * Compact ISO-4217 currency catalog (0, 2, and 3 minor-unit precision aware).
 * Zero external dependencies — ~4 KB minified.
 */
const RAW_CURRENCIES: Array<[string, string, string, 0 | 2 | 3, string?]> = [
  ['INR', '₹', 'Indian Rupee', 2, 'rupee rs india'],
  ['USD', '$', 'US Dollar', 2, 'dollar usa america'],
  ['EUR', '€', 'Euro', 2, 'europe eurozone'],
  ['GBP', '£', 'British Pound', 2, 'pound sterling uk'],
  ['THB', '฿', 'Thai Baht', 2, 'thailand baht'],
  ['AED', 'د.إ', 'UAE Dirham', 2, 'dubai uae dirham'],
  ['SGD', 'S$', 'Singapore Dollar', 2, 'singapore'],
  ['JPY', '¥', 'Japanese Yen', 0, 'japan yen'],
  ['AUD', 'A$', 'Australian Dollar', 2, 'australia'],
  ['CAD', 'C$', 'Canadian Dollar', 2, 'canada'],
  ['CHF', 'CHF', 'Swiss Franc', 2, 'switzerland'],
  ['CNY', '¥', 'Chinese Yuan', 2, 'china rmb'],
  ['HKD', 'HK$', 'Hong Kong Dollar', 2, 'hongkong'],
  ['KRW', '₩', 'South Korean Won', 0, 'korea won'],
  ['MYR', 'RM', 'Malaysian Ringgit', 2, 'malaysia'],
  ['IDR', 'Rp', 'Indonesian Rupiah', 0, 'bali indonesia'],
  ['VND', '₫', 'Vietnamese Dong', 0, 'vietnam dong'],
  ['PHP', '₱', 'Philippine Peso', 2, 'philippines'],
  ['LKR', 'Rs', 'Sri Lankan Rupee', 2, 'sri lanka'],
  ['NPR', 'Rs', 'Nepalese Rupee', 2, 'nepal'],
  ['BDT', '৳', 'Bangladeshi Taka', 2, 'bangladesh'],
  ['PKR', 'Rs', 'Pakistani Rupee', 2, 'pakistan'],
  ['NZD', 'NZ$', 'New Zealand Dollar', 2, 'new zealand'],
  ['SEK', 'kr', 'Swedish Krona', 2, 'sweden'],
  ['NOK', 'kr', 'Norwegian Krone', 2, 'norway'],
  ['DKK', 'kr', 'Danish Krone', 2, 'denmark'],
  ['PLN', 'zł', 'Polish Zloty', 2, 'poland'],
  ['CZK', 'Kč', 'Czech Koruna', 2, 'czech prague'],
  ['HUF', 'Ft', 'Hungarian Forint', 0, 'hungary'],
  ['RON', 'lei', 'Romanian Leu', 2, 'romania'],
  ['TRY', '₺', 'Turkish Lira', 2, 'turkey'],
  ['RUB', '₽', 'Russian Ruble', 2, 'russia'],
  ['UAH', '₴', 'Ukrainian Hryvnia', 2, 'ukraine'],
  ['SAR', '﷼', 'Saudi Riyal', 2, 'saudi arabia'],
  ['QAR', '﷼', 'Qatari Riyal', 2, 'qatar doha'],
  ['OMR', 'ر.ع.', 'Omani Rial', 3, 'oman'],
  ['KWD', 'د.ك', 'Kuwaiti Dinar', 3, 'kuwait'],
  ['BHD', 'BD', 'Bahraini Dinar', 3, 'bahrain'],
  ['JOD', 'JD', 'Jordanian Dinar', 3, 'jordan'],
  ['ILS', '₪', 'Israeli Shekel', 2, 'israel'],
  ['EGP', 'E£', 'Egyptian Pound', 2, 'egypt'],
  ['MAD', 'MAD', 'Moroccan Dirham', 2, 'morocco'],
  ['ZAR', 'R', 'South African Rand', 2, 'south africa'],
  ['NGN', '₦', 'Nigerian Naira', 2, 'nigeria'],
  ['KES', 'KSh', 'Kenyan Shilling', 2, 'kenya'],
  ['GHS', '₵', 'Ghanaian Cedi', 2, 'ghana'],
  ['TZS', 'TSh', 'Tanzanian Shilling', 0, 'tanzania'],
  ['MUR', 'Rs', 'Mauritian Rupee', 2, 'mauritius'],
  ['MVR', 'Rf', 'Maldivian Rufiyaa', 2, 'maldives'],
  ['BTN', 'Nu.', 'Bhutanese Ngultrum', 2, 'bhutan'],
  ['GEL', '₾', 'Georgian Lari', 2, 'georgia'],
  ['AMD', '֏', 'Armenian Dram', 2, 'armenia'],
  ['AZN', '₼', 'Azerbaijani Manat', 2, 'azerbaijan baku'],
  ['KZT', '₸', 'Kazakhstani Tenge', 2, 'kazakhstan'],
  ['UZS', 'soʻm', 'Uzbekistani Som', 2, 'uzbekistan'],
  ['TWD', 'NT$', 'New Taiwan Dollar', 2, 'taiwan'],
  ['KHR', '៛', 'Cambodian Riel', 2, 'cambodia'],
  ['LAK', '₭', 'Lao Kip', 2, 'laos'],
  ['MMK', 'K', 'Myanmar Kyat', 2, 'myanmar'],
  ['BND', 'B$', 'Brunei Dollar', 2, 'brunei'],
  ['BRL', 'R$', 'Brazilian Real', 2, 'brazil'],
  ['MXN', 'MX$', 'Mexican Peso', 2, 'mexico'],
  ['ARS', 'AR$', 'Argentine Peso', 2, 'argentina'],
  ['CLP', 'CL$', 'Chilean Peso', 0, 'chile'],
  ['COP', 'CO$', 'Colombian Peso', 0, 'colombia'],
  ['PEN', 'S/', 'Peruvian Sol', 2, 'peru'],
  ['UYU', '$U', 'Uruguayan Peso', 2, 'uruguay'],
  ['CRC', '₡', 'Costa Rican Colón', 2, 'costa rica'],
  ['DOP', 'RD$', 'Dominican Peso', 2, 'dominican'],
  ['GTQ', 'Q', 'Guatemalan Quetzal', 2, 'guatemala'],
  ['JMD', 'J$', 'Jamaican Dollar', 2, 'jamaica'],
  ['ISK', 'kr', 'Icelandic Króna', 0, 'iceland'],
  ['RSD', 'din', 'Serbian Dinar', 2, 'serbia'],
  ['BGN', 'лв', 'Bulgarian Lev', 2, 'bulgaria'],
  ['ALL', 'L', 'Albanian Lek', 2, 'albania'],
  ['MKD', 'ден', 'Macedonian Denar', 2, 'macedonia'],
  ['BAM', 'KM', 'Bosnia Convertible Mark', 2, 'bosnia'],
  ['MDL', 'L', 'Moldovan Leu', 2, 'moldova'],
  ['LBP', 'LL', 'Lebanese Pound', 2, 'lebanon'],
  ['TND', 'DT', 'Tunisian Dinar', 3, 'tunisia'],
  ['DZD', 'DA', 'Algerian Dinar', 2, 'algeria'],
  ['ETB', 'Br', 'Ethiopian Birr', 2, 'ethiopia'],
  ['UGX', 'USh', 'Ugandan Shilling', 0, 'uganda'],
  ['RWF', 'FRw', 'Rwandan Franc', 0, 'rwanda'],
  ['XOF', 'CFA', 'West African CFA', 0, 'west africa'],
  ['XAF', 'CFA', 'Central African CFA', 0, 'central africa'],
  ['XPF', 'CFP', 'CFP Franc', 0, 'polynesia tahiti'],
  ['FJD', 'FJ$', 'Fijian Dollar', 2, 'fiji'],
  ['SCR', 'SR', 'Seychellois Rupee', 2, 'seychelles'],
  ['MOP', 'MOP$', 'Macanese Pataca', 2, 'macau'],
  ['MNT', '₮', 'Mongolian Tugrik', 2, 'mongolia'],
  ['KGS', 'с', 'Kyrgyzstani Som', 2, 'kyrgyzstan'],
  ['TJS', 'SM', 'Tajikistani Somoni', 2, 'tajikistan'],
  ['BOB', 'Bs', 'Bolivian Boliviano', 2, 'bolivia'],
  ['PYG', '₲', 'Paraguayan Guarani', 0, 'paraguay'],
  ['PAB', 'B/', 'Panamanian Balboa', 2, 'panama'],
  ['TTD', 'TT$', 'Trinidad Dollar', 2, 'trinidad'],
  ['BBD', 'Bds$', 'Barbadian Dollar', 2, 'barbados'],
  ['BSD', 'B$', 'Bahamian Dollar', 2, 'bahamas'],
  ['BMD', 'BD$', 'Bermudian Dollar', 2, 'bermuda'],
  ['NAD', 'N$', 'Namibian Dollar', 2, 'namibia'],
  ['BWP', 'P', 'Botswana Pula', 2, 'botswana'],
  ['ZMW', 'ZK', 'Zambian Kwacha', 2, 'zambia'],
  ['AOA', 'Kz', 'Angolan Kwanza', 2, 'angola'],
  ['MZN', 'MT', 'Mozambican Metical', 2, 'mozambique'],
];

export const CURRENCY_CATALOG: CurrencyMeta[] = RAW_CURRENCIES.map(
  ([code, symbol, name, decimals, keywords]) => ({
    code,
    symbol,
    name,
    decimals,
    keywords,
  }),
);

const BY_CODE = new Map(CURRENCY_CATALOG.map((c) => [c.code, c]));

export function getCurrencyMeta(code?: CurrencyCode): CurrencyMeta {
  const upper = (code ?? 'INR').toUpperCase();
  return (
    BY_CODE.get(upper) ?? {
      code: upper || 'INR',
      symbol: upper || '₹',
      name: upper || 'Currency',
      decimals: 2,
    }
  );
}

export function searchCurrencies(query: string): CurrencyMeta[] {
  const q = query.trim().toLowerCase();
  if (!q) return CURRENCY_CATALOG.slice(0, 18);
  return CURRENCY_CATALOG.filter(
    (c) =>
      c.code.toLowerCase().includes(q) ||
      c.name.toLowerCase().includes(q) ||
      c.symbol.toLowerCase().includes(q) ||
      (c.keywords?.toLowerCase().includes(q) ?? false),
  );
}

export function toMinorUnits(value: number, decimals: 0 | 2 | 3 = 2): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  const sign = value < 0 ? -1 : 1;
  const minor = sign * Math.round(Math.abs(value) * factor + 1e-9);
  return Object.is(minor, -0) || minor === 0 ? 0 : minor;
}

export function fromMinorUnits(minor: number, decimals: 0 | 2 | 3 = 2): number {
  if (!Number.isFinite(minor) || minor === 0) return 0;
  const factor = Math.pow(10, decimals);
  const val = Math.round(minor) / factor;
  return Object.is(val, -0) || val === 0 ? 0 : val;
}

export function formatWithCurrencyCode(amount: number, code: CurrencyCode): string {
  const meta = getCurrencyMeta(code);
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const hasDec = meta.decimals > 0 && Math.abs(abs - Math.round(abs)) > 0.0005;
  const locale = meta.code === 'INR' ? 'en-IN' : 'en-US';
  const numText = new Intl.NumberFormat(locale, {
    minimumFractionDigits: hasDec ? Math.min(2, meta.decimals) : 0,
    maximumFractionDigits: meta.decimals,
  }).format(abs);
  const sign = safe < 0 ? '-' : '';
  const sep = meta.symbol.length > 2 && /[A-Za-z]/.test(meta.symbol) ? ' ' : '';
  return `${sign}${meta.symbol}${sep}${numText}`;
}

export function symbolToIsoCode(sym: CurrencySymbol): CurrencyCode {
  if (sym === '$') return 'USD';
  if (sym === '€') return 'EUR';
  if (sym === '£') return 'GBP';
  return 'INR';
}
