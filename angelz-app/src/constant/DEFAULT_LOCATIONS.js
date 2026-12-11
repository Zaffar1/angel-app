export const DEFAULT_LOCATIONS = {
  en: { lat: 40.73061, lng: -73.935242 }, // Long Island City, NY, USA
  he: { lat: 32.08493, lng: 34.83522 }, // Bnei Brak, Israel
};

/**
 * Returns the default map coordinates for the active app language.
 * Defaults to Bnei Brak when Hebrew is selected, and USA for English.
 */
export function getDefaultLocation(language = "en") {
  const base = String(language || "en").split("-")[0].toLowerCase();
  return DEFAULT_LOCATIONS[base] || DEFAULT_LOCATIONS.en;
}
