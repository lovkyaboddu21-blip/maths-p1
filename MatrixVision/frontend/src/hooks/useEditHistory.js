import { useCallback, useRef, useState } from 'react';

const MAX_HISTORY = 25;

/**
 * Non-destructive edit history hook storing each applied state
 * ({ effect, params, imageBase64 }) with clean Undo/Redo traversal.
 */
export default function useEditHistory() {
  const [stack, setStack] = useState([]);
  const [index, setIndex] = useState(-1);
  const restoringRef = useRef(false);

  const pushState = useCallback(
    ({ effect, params, imageBase64 = '' }) => {
      if (restoringRef.current) return;

      const key = JSON.stringify({ effect, params });
      setStack((prev) => {
        const sliced = prev.slice(0, index + 1);
        const last = sliced[sliced.length - 1];
        if (last && last._key === key) {
          if (imageBase64 && last.imageBase64 !== imageBase64) {
            const updated = [...sliced];
            updated[updated.length - 1] = { ...last, imageBase64 };
            return updated;
          }
          return prev;
        }
        const next = [...sliced, { effect, params, imageBase64, _key: key }].slice(
          -MAX_HISTORY
        );
        setIndex(next.length - 1);
        return next;
      });
    },
    [index]
  );

  const attachImageToLatest = useCallback((imageBase64) => {
    if (!imageBase64) return;
    setStack((prev) => {
      if (prev.length === 0) return prev;
      const updated = [...prev];
      const targetIdx = Math.min(index >= 0 ? index : updated.length - 1, updated.length - 1);
      updated[targetIdx] = { ...updated[targetIdx], imageBase64 };
      return updated;
    });
  }, [index]);

  const undo = useCallback(() => {
    if (index <= 0) return null;
    const nextIdx = index - 1;
    restoringRef.current = true;
    setIndex(nextIdx);
    return stack[nextIdx] || null;
  }, [index, stack]);

  const redo = useCallback(() => {
    if (index >= stack.length - 1) return null;
    const nextIdx = index + 1;
    restoringRef.current = true;
    setIndex(nextIdx);
    return stack[nextIdx] || null;
  }, [index, stack]);

  const finishRestore = useCallback(() => {
    restoringRef.current = false;
  }, []);

  return {
    historyLength: stack.length,
    historyIndex: index,
    canUndo: index > 0,
    canRedo: index >= 0 && index < stack.length - 1,
    pushState,
    attachImageToLatest,
    undo,
    redo,
    finishRestore,
  };
}
