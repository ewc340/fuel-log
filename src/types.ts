/** One trip to the pump. Mirrors the Obsidian frontmatter, plus `fullTank`. */
export interface FillUp {
  /** Local IndexedDB key (differs per device). */
  id?: number;
  /** Stable id shared across devices. */
  uid?: string;
  /** Last local change (ms); last write wins when syncing. */
  updatedAt?: number;
  /** Soft-deleted so the deletion can sync; hidden from the UI. */
  deleted?: boolean;
  /** 1 = changed locally and not yet pushed. */
  dirty?: number;
  /** Example data; never synced. */
  sample?: boolean;
  /** Local date-time, "YYYY-MM-DDTHH:mm". */
  date: string;
  /** Optional: an old fill-up you're backfilling may not have it. */
  odometer?: number;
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
  /** This fill's cost plus any no-odometer fills since the last reading (they fuelled these miles too). */
  costForMiles?: number;
  /** What the car promised last time (prev.dteAfter) vs. what you actually got (miles driven + dteBefore). */
  rangeAccuracy?: number;
  /** Odometer is not above the previous (by date) fill-up — likely a typo. */
  odometerIssue?: boolean;
}

/** Your preferences for a station + city pair. Synced; fill-ups are never changed by these. */
export interface Place {
  id?: number;
  /** Derived from the normalised station + city, so every device agrees on it. */
  uid: string;
  station: string;
  city?: string;
  /** Always offered as a quick pick. */
  pinned?: boolean;
  /** Never offered in quick picks or the dropdown. */
  hidden?: boolean;
  /** Added by hand (may have no fill-ups yet). */
  custom?: boolean;
  updatedAt?: number;
  deleted?: boolean;
  dirty?: number;
}
