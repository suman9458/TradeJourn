import { useState, useEffect, useRef } from 'react';

/**
 * Computes a single eased count-up frame value using cubic ease-out.
 * Guarantees exact target alignment once progress reaches 1.
 */
export function computeCountUpValue(startVal, targetVal, progress, decimals = 0) {
  const start = Number.isFinite(Number(startVal)) ? Number(startVal) : 0;
  const target = Number.isFinite(Number(targetVal)) ? Number(targetVal) : 0;
  const clamped = Math.max(0, Math.min(1, Number(progress) || 0));

  if (clamped >= 1) return target;
  const eased = 1 - Math.pow(1 - clamped, 3);
  const raw = start + (target - start) * eased;
  const factor = Math.pow(10, Math.max(0, Math.floor(decimals)));
  const rounded = factor === 1 ? Math.round(raw) : Math.round(raw * factor) / factor;
  // Avoid displaying "-0" while counting toward a negative value near zero
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Fast, hardware-timed count-up hook starting from 0 on mount and smoothly
 * interpolating on subsequent updates without snapping.
 */
export function useCountUp(targetValue, { duration = 450, decimals = 0 } = {}) {
  const safeTarget = Number.isFinite(Number(targetValue)) ? Number(targetValue) : 0;
  const [displayValue, setDisplayValue] = useState(0);
  const currentRef = useRef(0);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      currentRef.current = safeTarget;
      return;
    }

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const startVal = currentRef.current;

    if (prefersReducedMotion || duration <= 0 || Math.abs(safeTarget - startVal) < 1e-6) {
      const immediateRaf = window.requestAnimationFrame(() => {
        currentRef.current = safeTarget;
        setDisplayValue(safeTarget);
      });
      return () => window.cancelAnimationFrame(immediateRaf);
    }

    let rafId = null;
    let startTime = null;

    const tick = (timestamp) => {
      if (startTime === null) startTime = timestamp;
      const progress = Math.min(1, (timestamp - startTime) / duration);
      const nextVal = computeCountUpValue(startVal, safeTarget, progress, decimals);

      currentRef.current = nextVal;
      setDisplayValue(nextVal);

      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        currentRef.current = safeTarget;
        setDisplayValue(safeTarget);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [safeTarget, duration, decimals]);

  return displayValue;
}
