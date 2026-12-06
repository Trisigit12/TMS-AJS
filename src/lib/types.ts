export type Role = "owner" | "operational" | "marketing" | "driver";

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Owner",
  operational: "Operational",
  marketing: "Marketing",
  driver: "Driver",
};

export type FuelType = "pertalite" | "pertamax" | "solar" | "dexlite";

export type Row = Record<string, any>;

export const TRIP_STATUS: { value: string; label: string }[] = [
  { value: "draft", label: "Draft / Quotation" },
  { value: "assigned", label: "Unit & Driver Assigned" },
  { value: "on_the_way", label: "Dalam Perjalanan" },
  { value: "delivered", label: "Terkirim" },
  { value: "cancelled", label: "Dibatalkan" },
];
