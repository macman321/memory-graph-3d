// Optional React wrapper (React 18+). The element itself needs no framework.
//   import { MemoryGraph3D } from "memory-graph-3d/react";
//   <MemoryGraph3D endpoint="/api/memory-graph" style={{ height: 600 }} onSelect={(item) => ...} />
import { createElement, useEffect, useRef } from "react";

export function MemoryGraph3D({ endpoint, namespace, theme, legend, data, onSelect, onLoad, onError, ...rest }) {
  const ref = useRef(null);
  useEffect(() => {
    import("../dist/memory-graph-3d.js"); // browser only: registers <memory-graph-3d>
  }, []);
  useEffect(() => {
    if (data === undefined) return;
    customElements.whenDefined("memory-graph-3d").then(() => {
      if (ref.current) ref.current.data = data;
    });
  }, [data]);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const select = (e) => onSelect?.(e.detail);
    const load = (e) => onLoad?.(e.detail);
    const error = (e) => onError?.(e.detail);
    node.addEventListener("mg-select", select);
    node.addEventListener("mg-load", load);
    node.addEventListener("mg-error", error);
    return () => {
      node.removeEventListener("mg-select", select);
      node.removeEventListener("mg-load", load);
      node.removeEventListener("mg-error", error);
    };
  }, [onSelect, onLoad, onError]);
  return createElement("memory-graph-3d", { ref, endpoint, namespace, theme, legend, ...rest });
}
