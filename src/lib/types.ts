export const STATUSES = ["built", "unbuilt", "wishlist", "sold"] as const;
export const CONDITIONS = ["sealed", "complete_box", "complete", "incomplete"] as const;
export const FIG_STATUSES = ["owned", "built", "wishlist"] as const;
export const LIGHT_KITS = ["none", "owned", "installed", "wishlist"] as const;

export type SetStatus = (typeof STATUSES)[number];
export type SetCondition = (typeof CONDITIONS)[number];
export type FigStatus = (typeof FIG_STATUSES)[number];
export type LightKit = (typeof LIGHT_KITS)[number];

export type SetMinifig = {
  id: string;
  figNumber: string;
  name: string;
  quantity: number;
  imageUrl: string;
};

export type CollectionSet = {
  id: string;
  setNumber: string;
  name: string;
  theme: string;
  year: number | null;
  pieces: number | null;
  quantity: number;
  status: SetStatus;
  condition: SetCondition;
  purchasePrice: number | null;
  purchaseDate: string | null;
  location: string;
  notes: string;
  imageUrl: string;
  barcode: string;
  lightKit: LightKit;
  hasPhoto: boolean;
  isSample: boolean;
  minifigs: SetMinifig[];
  createdAt: string;
  updatedAt: string;
};

export type CollectionMinifig = {
  id: string;
  figNumber: string;
  name: string;
  series: string;
  quantity: number;
  status: FigStatus;
  imageUrl: string;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
};

export type SetInput = {
  setNumber: string;
  name: string;
  theme?: string;
  year?: number | null;
  pieces?: number | null;
  quantity?: number;
  status?: SetStatus;
  condition?: SetCondition;
  purchasePrice?: number | null;
  purchaseDate?: string | null;
  location?: string;
  notes?: string;
  imageUrl?: string;
  barcode?: string;
  lightKit?: LightKit;
  isSample?: boolean;
};

export type MinifigInput = {
  figNumber?: string;
  name: string;
  series?: string;
  quantity?: number;
  status?: FigStatus;
  imageUrl?: string;
  isSample?: boolean;
};

export type LookupResult = {
  setNumber: string;
  name: string;
  theme: string;
  year: number | null;
  pieces: number | null;
  imageUrl: string;
  minifigs: Array<{ figNumber: string; name: string; quantity: number; imageUrl: string }>;
};

export type MinifigLookupResult = {
  figNumber: string;
  name: string;
  imageUrl: string;
};

export type ScanKind = "barcode" | "qr" | "text";

export type OwnershipSummary = {
  owned: boolean;
  built: number;
  unbuilt: number;
  wishlist: number;
  label: string;
  sets: CollectionSet[];
};

export type ScanResolution = {
  kind: ScanKind;
  raw: string;
  barcode: string;
  setNumber: string;
  needsSetNumber: boolean;
  message: string;
  lookup: LookupResult | null;
  existing: CollectionSet | null;
  unbuiltMatch: CollectionSet | null;
  defaultStatus: SetStatus;
  promptMoveToBuilt: boolean;
  productTitle: string;
  ownership: OwnershipSummary;
};

export const PRESET_THEMES = [
  "Star Wars",
  "Technic",
  "Icons",
  "Ideas",
  "Botanicals",
  "City",
  "Harry Potter",
  "Speed Champions",
  "Architecture",
  "Marvel",
] as const;

export const STATUS_LABELS: Record<SetStatus, string> = {
  built: "Built",
  unbuilt: "Unbuilt",
  wishlist: "Wishlist",
  sold: "Sold",
};

export const FIG_STATUS_LABELS: Record<FigStatus, string> = {
  owned: "Owned",
  built: "Built",
  wishlist: "Wishlist",
};

export const LIGHT_KIT_LABELS: Record<LightKit, string> = {
  none: "No kit",
  owned: "Have kit",
  installed: "Installed",
  wishlist: "Want kit",
};

export const STATUS_CYCLE: Record<SetStatus, SetStatus> = {
  wishlist: "unbuilt",
  unbuilt: "built",
  built: "unbuilt",
  sold: "unbuilt",
};
