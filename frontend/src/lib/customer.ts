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
