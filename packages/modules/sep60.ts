/**
 * SEP-60 reverse-DNS aliases mapped to non-canonical legacy module product IDs.
 *
 * A module whose productId already equals its documented rdns is claimed
 * directly and does not need an entry here. Only add published aliases; an
 * incorrect mapping would suppress the wrong module. Applications can extend
 * this map with sep60.extraRdnsMap.
 */
export const rdnsToProductId: Readonly<Record<string, string>> = Object.freeze({});
