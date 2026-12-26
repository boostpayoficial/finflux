import React from 'react';
import { formatMoney, getActiveCurrency } from '../lib/format.js';

/**
 * Masked currency input that formats digits in real-time according to the
 * account's active currency (BRL "R$ 39,65", USD "$39.65", EUR "39,65 €").
 * Emits numeric float value via onChange(number).
 */
export default function CurrencyInput({
  value,
  onChange,
  currency = getActiveCurrency(),
  className = '',
  placeholder = '',
  autoFocus = false,
  required = false,
}) {
  const numVal = Number(value) || 0;
  const display = numVal > 0 ? formatMoney(numVal, currency) : '';

  const handleChange = (e) => {
    const digits = e.target.value.replace(/\D/g, '');
    if (!digits) {
      onChange(0);
      return;
    }
    const cents = Number.parseInt(digits, 10);
    onChange(Number((cents / 100).toFixed(2)));
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      autoFocus={autoFocus}
      required={required}
      value={display}
      onChange={handleChange}
      placeholder={placeholder || formatMoney(0, currency)}
      className={className}
    />
  );
}
