/** Whether `text` is a usable label: not empty after trimming, at most `max` characters trimmed. */
export const isTrimmedLabel = (text: string, max: number): boolean => {
  const trimmed = text.trim();
  return trimmed !== '' && trimmed.length <= max;
};
