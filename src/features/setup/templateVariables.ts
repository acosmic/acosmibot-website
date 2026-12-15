export interface VariableRange { start: number; end: number }

/** Offsets use the same UTF-16 units as selectionStart and selectionEnd. */
export function variableRanges(value: string, variables: readonly string[]): VariableRange[] {
  const ranges: VariableRange[] = [];
  if (!variables.length) return ranges;
  const allowed = new Set(variables);
  for (const match of value.matchAll(/\{\w+\}|\$\([^()\r\n]+\)/g)) {
    if (allowed.has(match[0])) ranges.push({ start: match.index, end: match.index + match[0].length });
  }
  return ranges;
}

/** Expand a deletion to include any complete variables it would split.
 * Leave ordinary characters, browser shortcuts and IME edits to the browser. */
export function variableDeletion(
  ranges: VariableRange[], start: number, end: number, inputType: string,
): VariableRange | undefined {
  if (inputType !== 'deleteContentBackward' && inputType !== 'deleteContentForward') return;
  const from = start === end && inputType === 'deleteContentBackward' ? start - 1 : start;
  const to = start === end && inputType === 'deleteContentForward' ? end + 1 : end;
  let left = start;
  let right = end;
  for (const range of ranges) {
    if (range.start < to && range.end > from) {
      left = Math.min(left, range.start);
      right = Math.max(right, range.end);
    }
  }
  if (left !== start || right !== end) return { start: left, end: right };
}
