export function pageArgs(limit: number | string = 50, offset: number | string = 0) {
  const parsedLimit = Math.floor(Number(limit));
  const parsedOffset = Math.floor(Number(offset));
  return {
    limit: Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 100) : 50,
    offset: Number.isFinite(parsedOffset) ? Math.max(parsedOffset, 0) : 0,
  };
}
