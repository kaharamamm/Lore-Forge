declare module 'hyphen/tr/index.js' {
  const tr: { hyphenateSync(text: string, options?: { hyphenChar?: string; minWordLength?: number }): string };
  export default tr;
}
declare module 'hyphen/en-us/index.js' {
  const en: { hyphenateSync(text: string, options?: { hyphenChar?: string; minWordLength?: number }): string };
  export default en;
}
