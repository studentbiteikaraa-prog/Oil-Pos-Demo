import { useState, useEffect, useCallback } from 'react';

export type PrintDocType = 'POS_INVOICE' | 'LEDGER_RECEIPT' | 'LEDGER_STATEMENT';

export interface PrintFieldDef {
  key: string;
  label: string;
  category: string;
  defaultVisible: boolean;
}

export const POS_INVOICE_FIELD_DEFS: PrintFieldDef[] = [
  // Header
  { key: 'companyName', label: 'Company Name (English)', category: 'Header (ہیڈر)', defaultVisible: true },
  { key: 'urduName', label: 'Urdu Name (اردو نام)', category: 'Header (ہیڈر)', defaultVisible: true },
  { key: 'businessTagline', label: 'Business Tagline (Wholesale/Retail)', category: 'Header (ہیڈر)', defaultVisible: true },
  { key: 'customHeader', label: 'Custom Header Slogan', category: 'Header (ہیڈر)', defaultVisible: true },
  { key: 'proprietorNames', label: 'Proprietor Names (پروپرائٹر)', category: 'Header (ہیڈر)', defaultVisible: true },
  { key: 'address', label: 'Shop Address (پتہ)', category: 'Header (ہیڈر)', defaultVisible: true },
  { key: 'phone', label: 'Phone / WhatsApp (فون نمبر)', category: 'Header (ہیڈر)', defaultVisible: true },

  // Invoice Meta
  { key: 'invoiceNumber', label: 'Invoice # (انوائس نمبر)', category: 'Invoice Info (بل تفصیل)', defaultVisible: true },
  { key: 'dateTime', label: 'Date & Time (تاریخ و وقت)', category: 'Invoice Info (بل تفصیل)', defaultVisible: true },
  { key: 'customerName', label: 'Customer Name (کسٹمر)', category: 'Invoice Info (بل تفصیل)', defaultVisible: true },
  { key: 'customerPhone', label: 'Customer Phone (کسٹمر فون)', category: 'Invoice Info (بل تفصیل)', defaultVisible: true },
  { key: 'salesman', label: 'Salesman / Rep (سیلزمین)', category: 'Invoice Info (بل تفصیل)', defaultVisible: true },
  { key: 'paymentMode', label: 'Payment Mode (CASH/BANK)', category: 'Invoice Info (بل تفصیل)', defaultVisible: true },
  { key: 'saleType', label: 'Sale Type (COUNTER / VAN)', category: 'Invoice Info (بل تفصیل)', defaultVisible: true },
  { key: 'deliveryBanner', label: 'Delivery Status Banner (ڈیلیوری اسٹیٹس)', category: 'Invoice Info (بل تفصیل)', defaultVisible: true },

  // Items Table
  { key: 'itemUnit', label: 'Item Unit (Carton / Piece)', category: 'Items Table (اشیاء)', defaultVisible: true },
  { key: 'itemRate', label: 'Rate Column (ریٹ)', category: 'Items Table (اشیاء)', defaultVisible: true },
  { key: 'itemTotal', label: 'Row Total Column (ٹوٹل)', category: 'Items Table (اشیاء)', defaultVisible: true },
  { key: 'itemDeliveryBadge', label: 'Per-Item Delivery / Amanat Status', category: 'Items Table (اشیاء)', defaultVisible: true },
  { key: 'focBonusRows', label: 'FOC / Scheme Bonus Rows (مفت بونس)', category: 'Items Table (اشیاء)', defaultVisible: true },

  // Totals
  { key: 'grossTotal', label: 'Gross Total (کل رقم)', category: 'Totals (حساب کتاب)', defaultVisible: true },
  { key: 'discount', label: 'Discount (رعایت)', category: 'Totals (حساب کتاب)', defaultVisible: true },
  { key: 'netBill', label: 'Net Bill (خالص بل)', category: 'Totals (حساب کتاب)', defaultVisible: true },
  { key: 'previousUdhar', label: 'Previous Udhar (سابقہ ادھار)', category: 'Totals (حساب کتاب)', defaultVisible: true },
  { key: 'grandTotal', label: 'Grand Total (مجموعی ٹوٹل)', category: 'Totals (حساب کتاب)', defaultVisible: true },
  { key: 'paidAmount', label: 'Paid Amount (وصول شدہ رقم)', category: 'Totals (حساب کتاب)', defaultVisible: true },
  { key: 'splitBreakdown', label: 'Split Cash/Bank Breakdown', category: 'Totals (حساب کتاب)', defaultVisible: true },
  { key: 'remainingBalance', label: 'Remaining Balance (باقی بقایا)', category: 'Totals (حساب کتاب)', defaultVisible: true },

  // Extras & Footer
  { key: 'deliveryBreakdownBox', label: 'Amanat / Godown Delivery Box', category: 'Footer & Extras (فوٹر)', defaultVisible: true },
  { key: 'focBannerBox', label: 'Scheme / FOC Summary Box', category: 'Footer & Extras (فوٹر)', defaultVisible: true },
  { key: 'termsFooter', label: 'Terms & Footer Note (شرائط)', category: 'Footer & Extras (فوٹر)', defaultVisible: true },
  { key: 'thankYouFooter', label: 'Thank You / System Tag', category: 'Footer & Extras (فوٹر)', defaultVisible: true },
];

export const LEDGER_RECEIPT_FIELD_DEFS: PrintFieldDef[] = [
  // Header
  { key: 'companyName', label: 'Company Name (English)', category: 'Header (ہیڈر)', defaultVisible: true },
  { key: 'urduName', label: 'Urdu Name (اردو نام)', category: 'Header (ہیڈر)', defaultVisible: true },
  { key: 'customHeader', label: 'Custom Header Slogan', category: 'Header (ہیڈر)', defaultVisible: true },
  { key: 'address', label: 'Shop Address (پتہ)', category: 'Header (ہیڈر)', defaultVisible: true },
  { key: 'phone', label: 'Phone Numbers (فون نمبر)', category: 'Header (ہیڈر)', defaultVisible: true },
  { key: 'voucherBadge', label: 'Voucher Type Badge (وصولی/ادائیگی)', category: 'Header (ہیڈر)', defaultVisible: true },

  // Metadata
  { key: 'receiptNumber', label: 'Invoice / Receipt # (رسید نمبر)', category: 'Party & Meta (پارٹی تفصیل)', defaultVisible: true },
  { key: 'dateTime', label: 'Date & Time (تاریخ و وقت)', category: 'Party & Meta (پارٹی تفصیل)', defaultVisible: true },
  { key: 'billRef', label: 'Bill / Voucher Ref #', category: 'Party & Meta (پارٹی تفصیل)', defaultVisible: true },
  { key: 'partyName', label: 'Party Name (پارٹی نام)', category: 'Party & Meta (پارٹی تفصیل)', defaultVisible: true },
  { key: 'partyType', label: 'Party Type (گاہک / سپلائر)', category: 'Party & Meta (پارٹی تفصیل)', defaultVisible: true },
  { key: 'ownerAndPhone', label: 'Owner & Phone (مالک و فون)', category: 'Party & Meta (پارٹی تفصیل)', defaultVisible: true },
  { key: 'paymentMode', label: 'Payment Mode (CASH/BANK)', category: 'Party & Meta (پارٹی تفصیل)', defaultVisible: true },
  { key: 'channel', label: 'Channel (دکان / وین)', category: 'Party & Meta (پارٹی تفصیل)', defaultVisible: true },
  { key: 'reference', label: 'Reference Note (حوالہ)', category: 'Party & Meta (پارٹی تفصیل)', defaultVisible: true },

  // Financials
  { key: 'previousBalance', label: 'Previous Balance (سابقہ بقایا)', category: 'Financials (رقم)', defaultVisible: true },
  { key: 'paidAmount', label: 'Paid / Received Amount (وصول/ادا رقم)', category: 'Financials (رقم)', defaultVisible: true },
  { key: 'remainingBalance', label: 'Remaining Balance (خالص باقی)', category: 'Financials (رقم)', defaultVisible: true },

  // Footer
  { key: 'notes', label: 'Narration / Reason (تفصیل و وجہ)', category: 'Footer & Extras (فوٹر)', defaultVisible: true },
  { key: 'recordedBy', label: 'Recorded By / Operator', category: 'Footer & Extras (فوٹر)', defaultVisible: true },
  { key: 'barcode', label: 'Barcode & Ref Code', category: 'Footer & Extras (فوٹر)', defaultVisible: true },
  { key: 'signatures', label: 'Signature Lines (دستخط)', category: 'Footer & Extras (فوٹر)', defaultVisible: true },
  { key: 'bottomNotice', label: 'Computerized Notice & Footer', category: 'Footer & Extras (فوٹر)', defaultVisible: true },
];

export const LEDGER_STATEMENT_FIELD_DEFS: PrintFieldDef[] = [
  // Letterhead
  { key: 'companyName', label: 'Company Name (English)', category: 'Letterhead (لیٹر ہیڈ)', defaultVisible: true },
  { key: 'urduName', label: 'Urdu Name (اردو نام)', category: 'Letterhead (لیٹر ہیڈ)', defaultVisible: true },
  { key: 'customHeader', label: 'Custom Header Slogan', category: 'Letterhead (لیٹر ہیڈ)', defaultVisible: true },
  { key: 'address', label: 'Shop Address (پتہ)', category: 'Letterhead (لیٹر ہیڈ)', defaultVisible: true },
  { key: 'phone', label: 'Phone Numbers (فون نمبر)', category: 'Letterhead (لیٹر ہیڈ)', defaultVisible: true },
  { key: 'statementBadge', label: 'Statement Title & Print Date', category: 'Letterhead (لیٹر ہیڈ)', defaultVisible: true },

  // Party & Summary
  { key: 'partyOwner', label: 'Owner / Contact Person', category: 'Party & Summary (پارٹی خلاصہ)', defaultVisible: true },
  { key: 'partyPhone', label: 'Party Phone (فون)', category: 'Party & Summary (پارٹی خلاصہ)', defaultVisible: true },
  { key: 'partyAddress', label: 'Party Address / Area (پتہ)', category: 'Party & Summary (پارٹی خلاصہ)', defaultVisible: true },
  { key: 'summaryBox', label: 'Totals Summary Box (کل ڈیبٹ/کریڈٹ/بیلنس)', category: 'Party & Summary (پارٹی خلاصہ)', defaultVisible: true },

  // Table Columns
  { key: 'colDate', label: 'Date Column (تاریخ)', category: 'Table Columns (جدول کے کالم)', defaultVisible: true },
  { key: 'colType', label: 'Type Column (قسم)', category: 'Table Columns (جدول کے کالم)', defaultVisible: true },
  { key: 'colRef', label: 'Ref # Column (حوالہ نمبر)', category: 'Table Columns (جدول کے کالم)', defaultVisible: true },
  { key: 'colDescription', label: 'Description Column (تفصیل)', category: 'Table Columns (جدول کے کالم)', defaultVisible: true },
  { key: 'colDebit', label: 'Debit Column (ڈیبٹ)', category: 'Table Columns (جدول کے کالم)', defaultVisible: true },
  { key: 'colCredit', label: 'Credit Column (کریڈٹ)', category: 'Table Columns (جدول کے کالم)', defaultVisible: true },
  { key: 'colBalance', label: 'Running Balance Column (بیلنس)', category: 'Table Columns (جدول کے کالم)', defaultVisible: true },

  // Footer
  { key: 'signatures', label: 'Signatures Block (دستخط)', category: 'Footer (فوٹر)', defaultVisible: true },
  { key: 'bottomNotice', label: 'System Generated Note', category: 'Footer (فوٹر)', defaultVisible: true },
];

export const FIELD_DEFS_BY_TYPE: Record<PrintDocType, PrintFieldDef[]> = {
  POS_INVOICE: POS_INVOICE_FIELD_DEFS,
  LEDGER_RECEIPT: LEDGER_RECEIPT_FIELD_DEFS,
  LEDGER_STATEMENT: LEDGER_STATEMENT_FIELD_DEFS,
};

const STORAGE_KEY_PREFIX = 'oil_pos_print_fields_v1_';
const CHANGE_EVENT = 'oil-pos-print-fields-updated';

export type PrintFieldMap = Record<string, boolean>;

export const buildDefaultFieldMap = (docType: PrintDocType, settings?: any): PrintFieldMap => {
  const defs = FIELD_DEFS_BY_TYPE[docType];
  const map: PrintFieldMap = {};
  for (const def of defs) {
    map[def.key] = def.defaultVisible;
  }
  if (settings) {
    if (settings.showCompanyNameOnPrint === false) map.companyName = false;
    if (settings.showUrduNameOnPrint === false) map.urduName = false;
    if (settings.showAddressOnPrint === false) map.address = false;
    if (settings.showPhoneOnPrint === false) map.phone = false;
    if (docType === 'POS_INVOICE') {
      if (settings.showPreviousDueOnPrint === false) map.previousUdhar = false;
      if (settings.showSalesRepOnPrint === false) map.salesman = false;
      if (settings.showTermsOnInvoice === false) map.termsFooter = false;
    }
  }
  return map;
};

export const getPrintFieldVisibility = (docType: PrintDocType, settings?: any): PrintFieldMap => {
  const defaults = buildDefaultFieldMap(docType, settings);
  try {
    const raw = localStorage.getItem(`${STORAGE_KEY_PREFIX}${docType}`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
};

export const savePrintFieldVisibility = (docType: PrintDocType, map: PrintFieldMap): void => {
  try {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}${docType}`, JSON.stringify(map));
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { docType, map } }));
  } catch (e) {
    console.error('Failed to save print field visibility:', e);
  }
};

export const usePrintFieldVisibility = (docType: PrintDocType, settings?: any) => {
  const [fields, setFields] = useState<PrintFieldMap>(() => getPrintFieldVisibility(docType, settings));

  // Sync if settings arrive asynchronously and no user override exists yet
  useEffect(() => {
    const raw = localStorage.getItem(`${STORAGE_KEY_PREFIX}${docType}`);
    if (!raw && settings) {
      setFields(buildDefaultFieldMap(docType, settings));
    }
  }, [docType, settings]);

  useEffect(() => {
    const handler = (ev: Event) => {
      const customEv = ev as CustomEvent;
      if (!customEv.detail || customEv.detail.docType === docType) {
        setFields(getPrintFieldVisibility(docType, settings));
      }
    };
    window.addEventListener(CHANGE_EVENT, handler);
    return () => window.removeEventListener(CHANGE_EVENT, handler);
  }, [docType, settings]);

  const toggleField = useCallback((key: string, value?: boolean) => {
    setFields((prev) => {
      const next = { ...prev, [key]: value !== undefined ? value : !prev[key] };
      savePrintFieldVisibility(docType, next);
      return next;
    });
  }, [docType]);

  const setAllFields = useCallback((value: boolean) => {
    const defs = FIELD_DEFS_BY_TYPE[docType];
    const next: PrintFieldMap = {};
    for (const d of defs) next[d.key] = value;
    setFields(next);
    savePrintFieldVisibility(docType, next);
  }, [docType]);

  const resetFields = useCallback(() => {
    try {
      localStorage.removeItem(`${STORAGE_KEY_PREFIX}${docType}`);
    } catch {}
    const defaults = buildDefaultFieldMap(docType, settings);
    setFields(defaults);
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { docType, map: defaults } }));
  }, [docType, settings]);

  return { fields, toggleField, setAllFields, resetFields };
};
