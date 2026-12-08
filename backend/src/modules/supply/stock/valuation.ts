/**
 * Weighted average cost per store and item. Pure functions over a balance (quantity, value);
 * quantities are kept to 3 decimals, values to paise, average cost to 4 decimals.
 */

export interface Balance {
  quantity: number;
  value: number;
}

export interface Applied extends Balance {
  avgCost: number;
  /** Signed quantity and value of the movement itself. */
  movementQty: number;
  movementValue: number;
  rate: number;
}

const EPSILON = 0.0005;

export const roundQty = (value: number) => Math.round((value + Number.EPSILON) * 1000) / 1000;
export const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const roundRate = (value: number) => Math.round((value + Number.EPSILON) * 10000) / 10000;

const average = (quantity: number, value: number) => (quantity > EPSILON ? roundRate(Math.max(0, value) / quantity) : 0);

export class InsufficientStockError extends Error {
  constructor(public available: number, public requested: number) {
    super(`Insufficient stock: ${available} available, ${requested} requested`);
    this.name = 'InsufficientStockError';
  }
}

export class InconsistentReversalError extends Error {
  constructor() {
    super('Stock has moved since this document was posted, so it cannot be reversed exactly');
    this.name = 'InconsistentReversalError';
  }
}

/** Goods coming in at a known rate. */
export const applyInflow = (balance: Balance, quantity: number, rate: number): Applied => {
  const qty = roundQty(quantity);
  const movementValue = roundMoney(qty * rate);
  const newQty = roundQty(balance.quantity + qty);
  const newValue = roundMoney(balance.value + movementValue);
  return { quantity: newQty, value: newValue, avgCost: average(newQty, newValue), movementQty: qty, movementValue, rate: roundRate(rate) };
};

/** Goods going out at the current average cost; refuses to take the balance below zero. */
export const applyOutflow = (balance: Balance, quantity: number): Applied => {
  const qty = roundQty(quantity);
  if (qty > balance.quantity + EPSILON) throw new InsufficientStockError(roundQty(balance.quantity), qty);
  const clearsStock = Math.abs(balance.quantity - qty) <= EPSILON;
  const outValue = clearsStock ? roundMoney(balance.value) : roundMoney(Math.min(balance.value, qty * average(balance.quantity, balance.value)));
  const newQty = clearsStock ? 0 : roundQty(balance.quantity - qty);
  const newValue = clearsStock ? 0 : roundMoney(balance.value - outValue);
  return {
    quantity: newQty,
    value: newValue,
    avgCost: clearsStock ? average(balance.quantity, balance.value) : average(newQty, newValue),
    movementQty: -qty,
    movementValue: -outValue,
    rate: qty > 0 ? roundRate(outValue / qty) : 0
  };
};

/**
 * Undoes a movement at exactly its original quantity and value, so the matching journal
 * reversal agrees with the stock value. Refuses when that would leave negative stock or value,
 * or value with no quantity behind it.
 */
export const applyReversal = (balance: Balance, original: { quantity: number; value: number; rate: number }): Applied => {
  const movementQty = roundQty(-original.quantity);
  const movementValue = roundMoney(-original.value);
  const newQty = roundQty(balance.quantity + movementQty);
  if (newQty < -EPSILON) throw new InsufficientStockError(roundQty(balance.quantity), Math.abs(movementQty));
  const newValue = roundMoney(balance.value + movementValue);
  const quantity = Math.max(0, newQty);
  if (newValue < -0.005 || (quantity <= EPSILON && Math.abs(newValue) > 0.01)) throw new InconsistentReversalError();
  const value = quantity <= EPSILON ? 0 : newValue;
  return { quantity, value, avgCost: average(quantity, value), movementQty, movementValue, rate: original.rate };
};
