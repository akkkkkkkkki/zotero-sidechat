/** Coordinates in PDF page space, independent of zoom and reader window size. */
export type PDFSelectionPosition = {
  pageIndex: number;
  rects: number[][];
  nextPageRects?: number[][];
};

export function readPDFPosition(value: unknown): PDFSelectionPosition | undefined {
  if (!value || typeof value !== "object") return undefined;
  const position = value as Partial<PDFSelectionPosition>;
  // Reader arrays can belong to an unprivileged iframe. Never call their
  // methods with privileged callbacks, or retain arrays allocated in that realm.
  const copyRects = (value: unknown): number[][] | undefined => {
    if (!Array.isArray(value) || value.length < 1 || value.length > 4096) return undefined;
    const result: number[][] = [];
    // Iterators also execute code in the foreign realm.
    // eslint-disable-next-line @typescript-eslint/prefer-for-of
    for (let i = 0; i < value.length; i++) {
      const rect: unknown = value[i];
      if (!Array.isArray(rect) || rect.length !== 4) return undefined;
      const numbers: number[] = [];
      for (let j = 0; j < 4; j++) {
        const n: unknown = rect[j];
        if (typeof n !== "number" || !Number.isFinite(n)) return undefined;
        numbers.push(n);
      }
      if ((numbers[0] ?? 0) > (numbers[2] ?? 0) || (numbers[1] ?? 0) > (numbers[3] ?? 0))
        return undefined;
      result.push(numbers);
    }
    return result;
  };
  try {
    if (
      typeof position.pageIndex !== "number" ||
      !Number.isSafeInteger(position.pageIndex) ||
      position.pageIndex < 0
    )
      return undefined;
    const rects = copyRects(position.rects);
    const nextPageRects =
      position.nextPageRects === undefined ? undefined : copyRects(position.nextPageRects);
    if (!rects || (position.nextPageRects !== undefined && !nextPageRects)) return undefined;
    return { pageIndex: position.pageIndex, rects, ...(nextPageRects ? { nextPageRects } : {}) };
  } catch {
    // A destroyed reader must not prevent the fallback page link from working.
    return undefined;
  }
}
