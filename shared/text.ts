/** English possessive for a label: "Men" → "Men's", "Kids" → "Kids'" (plural nouns ending in s take only an apostrophe). */
export const possessive = (label: string) => (/s$/i.test(label) ? `${label}'` : `${label}'s`);
