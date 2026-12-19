import { cache } from "react";
import { getDb } from "./db/client";
import { appCtx, appStorage } from "./app-context";
import { getListingVisibility, getPublicListing } from "./modules/catalog/public";
import { getPublicProfile } from "./modules/makers";

// Authoritative (uncached) public reads for pages. React's cache() only dedupes
// within one request, so generateMetadata and the page share a single query.

export const loadListing = cache((slug: string) => getPublicListing(getDb(), appStorage(), slug));
export const loadVisibility = cache((slug: string) => getListingVisibility(getDb(), slug));
export const loadProfile = cache((handle: string) => getPublicProfile(appCtx(), handle.toLowerCase()));
