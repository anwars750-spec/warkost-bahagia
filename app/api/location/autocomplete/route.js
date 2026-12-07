import { createAutocompleteHandler } from "../../../../lib/geo-location-api.mjs";
import { geoapifyAutocompleteTransport } from "../../../../lib/geoapify-autocomplete-transport.mjs";
export const runtime = "nodejs";
export const POST = createAutocompleteHandler({ transport: geoapifyAutocompleteTransport });
