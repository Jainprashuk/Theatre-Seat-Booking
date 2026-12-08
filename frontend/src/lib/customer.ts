// Remember the last name and phone on this device so returning users do not
// retype them. Nothing sensitive: no login exists, and this never leaves the browser.
const KEY = "seatwise.customer";

export interface Customer {
  name: string;
  phone: string;
}

export function loadCustomer(): Customer {
  try {
    return { name: "", phone: "", ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return { name: "", phone: "" };
  }
}

export function saveCustomer(customer: Customer) {
  localStorage.setItem(KEY, JSON.stringify(customer));
}

/** Same rule as the API: 10 digits starting 6-9, after stripping +91 / 0 / spaces. */
export function isValidPhone(raw: string) {
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits);
}
