/** One trip to the pump. Mirrors the Obsidian frontmatter, plus `fullTank`. */
export interface FillUp {
  id?: number;
  /** Local date-time, "YYYY-MM-DDTHH:mm". */
  date: string;
  odometer: number;
  gallons: number;
  pricePerGallon: number;
  totalCost: number;
  station?: string;
  city?: string;
  /** Did you fill the tank to full? Tank-to-tank MPG needs this. Defaults to true. */
  fullTank: boolean;
  /** Obsidian `added_from_empty`. */
  fromEmpty: boolean;
  /** The car's displayed MPG before filling (Obsidian `mpg_before`). */
  mpgDisplayed?: number;
  /** Distance-to-empty shown before / after filling. */
  dteBefore?: number;
  dteAfter?: number;
  notes?: string;
  createdAt: number;
}

/** A fill-up plus values derived from its neighbours. */
export interface FillUpWithStats extends FillUp {
  milesSincePrev?: number;
  daysSincePrev?: number;
  /** Tank-to-tank MPG, only set on full fills that follow a full fill. */
  mpgComputed?: number;
  costPerMile?: number;
  /** What the car promised last time (prev.dteAfter) vs. what you actually got (miles driven + dteBefore). */
  rangeAccuracy?: number;
  /** Odometer is not above the previous (by date) fill-up — likely a typo. */
  odometerIssue?: boolean;
}
