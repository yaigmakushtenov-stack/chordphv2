import { useEffect, useEffectEvent, type RefObject } from "react";

function distance(touches: TouchList): number {
  const [first, second] = touches;
  return Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
}

export function useChartPinchZoom(
  chartRef: RefObject<HTMLElement | null>,
  zoom: number,
  min: number,
  max: number,
  step: number,
  onChange: (zoom: number) => void,
): void {
  const currentZoom = useEffectEvent(() => zoom);
  const updateZoom = useEffectEvent((value: number) => {
    const rounded = Math.round(value / step) * step;
    const next = Math.min(max, Math.max(min, rounded));
    if (next !== zoom) onChange(next);
  });

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const previousAction = chart.style.touchAction;
    chart.style.touchAction = "pan-x pan-y";
    let startDistance = 0;
    let startZoom = 0;

    function reset(): void {
      startDistance = 0;
    }

    function start(event: TouchEvent): void {
      reset();
      if (event.touches.length !== 2) return;
      if (event.cancelable) event.preventDefault();
      startDistance = distance(event.touches);
      startZoom = currentZoom();
    }

    function move(event: TouchEvent): void {
      if (!startDistance || event.touches.length !== 2) return;
      if (event.cancelable) event.preventDefault();
      updateZoom(startZoom * distance(event.touches) / startDistance);
    }

    function preventPageZoom(event: Event): void {
      if (event.cancelable) event.preventDefault();
    }

    const controller = new AbortController();
    const options = { passive: false, signal: controller.signal };
    chart.addEventListener("touchstart", start, options);
    chart.addEventListener("touchmove", move, options);
    chart.addEventListener("touchend", reset, options);
    chart.addEventListener("touchcancel", reset, options);
    chart.addEventListener("gesturestart", preventPageZoom, options);
    chart.addEventListener("gesturechange", preventPageZoom, options);

    return () => {
      controller.abort();
      chart.style.touchAction = previousAction;
    };
  }, [chartRef]);
}
