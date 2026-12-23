// Can I afford this before payday?
//
// The price comes off today's cash, and the same rule runs again. There is no
// second rule here, so the answer can never disagree with calculateBreathingRoom.

import { calculateBreathingRoom, type BreathingRoom, type BreathingRoomInput } from "./engine.js";

export type Affordability = {
  priceCents: number;
  /** True when every bill due before payday is still covered after buying it. */
  affordable: boolean;
  /** Your breathing room without buying it. */
  before: BreathingRoom;
  /** Your breathing room if you buy it today. */
  after: BreathingRoom;
};

/** What one purchase, paid in full today, does to the days before payday. */
export function canIAfford(input: BreathingRoomInput, priceCents: number): Affordability {
  const before = calculateBreathingRoom(input);
  if (!Number.isSafeInteger(priceCents)) throw new TypeError("priceCents must be a whole number.");
  if (priceCents <= 0) throw new RangeError("The price must be more than zero.");
  const cashCents = input.cashCents - priceCents;
  if (!Number.isSafeInteger(cashCents)) throw new RangeError("These amounts are too large to add up exactly.");
  const after = calculateBreathingRoom({ ...input, cashCents });
  return { priceCents, affordable: after.state !== "tight", before, after };
}
