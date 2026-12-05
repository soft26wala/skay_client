import { useMemo } from "react";
import { Box, ExternalLink, Rotate3d } from "lucide-react";

/**
 * Parses a raw 3D model URL or iframe embed snippet into a normalized viewer config.
 * Supports Sketchfab (model URL, embed URL, or iframe code), direct .glb/.gltf files,
 * p3d.in, Spline, Vectary, and generic 3D embed URLs.
 */
export function parse3DModelSource(rawInput) {
  if (!rawInput || typeof rawInput !== "string") return null;

  let trimmed = rawInput.trim();
  if (!trimmed) return null;

  // 1. Extract src if full <iframe ...> HTML was pasted
  const iframeMatch = trimmed.match(/<iframe[^>]+src=["']([^"']+)["']/i);
  if (iframeMatch && iframeMatch[1]) {
    trimmed = iframeMatch[1].trim();
  }

  // 2. Direct .glb / .gltf 3D model file -> Google <model-viewer>
  const cleanPath = trimmed.split("?")[0].toLowerCase();
  if (cleanPath.endsWith(".glb") || cleanPath.endsWith(".gltf")) {
    return {
      type: "model-viewer",
      src: trimmed,
      provider: "Interactive 3D",
      externalUrl: trimmed,
    };
  }

  // 3. Sketchfab URLs:
  //    - https://sketchfab.com/3d-models/name-slug-32hexuid
  //    - https://sketchfab.com/models/32hexuid
  //    - https://sketchfab.com/models/32hexuid/embed
  if (trimmed.includes("sketchfab.com")) {
    if (trimmed.includes("/embed")) {
      const hasQuery = trimmed.includes("?");
      const embedSrc = trimmed.includes("autostart=")
        ? trimmed
        : `${trimmed}${hasQuery ? "&" : "?"}autostart=1&ui_hint=2`;
      return {
        type: "iframe",
        src: embedSrc,
        provider: "Sketchfab 3D",
        externalUrl: trimmed.split("/embed")[0],
      };
    }

    const uidMatch =
      trimmed.match(/sketchfab\.com\/models\/([a-f0-9]{32})/i) ||
      trimmed.match(/sketchfab\.com\/3d-models\/[^/?#]+-([a-f0-9]{32})/i) ||
      trimmed.match(/([a-f0-9]{32})/i);

    if (uidMatch && uidMatch[1]) {
      const uid = uidMatch[1];
      return {
        type: "iframe",
        src: `https://sketchfab.com/models/${uid}/embed?autostart=1&ui_hint=2&ui_theme=dark`,
        provider: "Sketchfab 3D",
        externalUrl: `https://sketchfab.com/models/${uid}`,
      };
    }
  }

  // 4. p3d.in URLs -> convert https://p3d.in/<id> to https://p3d.in/e/<id>
  if (trimmed.includes("p3d.in/") && !trimmed.includes("p3d.in/e/")) {
    const p3dMatch = trimmed.match(/p3d\.in\/([a-zA-Z0-9_-]+)/i);
    if (p3dMatch && p3dMatch[1]) {
      return {
        type: "iframe",
        src: `https://p3d.in/e/${p3dMatch[1]}`,
        provider: "p3d.in 3D",
        externalUrl: trimmed,
      };
    }
  }

  // 5. Generic https:// embed URLs (Spline, Vectary, Cappasity, Clara.io, etc.)
  if (/^https?:\/\//i.test(trimmed)) {
    return {
      type: "iframe",
      src: trimmed,
      provider: "3D View",
      externalUrl: trimmed,
    };
  }

  return null;
}

const Product3DViewer = ({ url, productName = "Product", poster = "" }) => {
  const parsed = useMemo(() => parse3DModelSource(url), [url]);

  if (!parsed) {
    return (
      <div className="w-full h-[380px] sm:h-[440px] flex flex-col items-center justify-center text-center p-6 rounded-2xl bg-slate-900/5 border border-border/60">
        <Box className="w-10 h-10 text-amber-600 mb-3" />
        <p className="text-sm font-bold text-foreground">
          3D Preview Unavailable
        </p>
        <p className="text-xs text-muted-foreground mt-1">
          The provided 3D model URL could not be loaded.
        </p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-[380px] sm:h-[440px] rounded-2xl overflow-hidden bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 border border-champagne/30 shadow-inner">
      {/* Top Helper Badge */}
      <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/70 backdrop-blur-md text-amber-300 border border-amber-400/30 text-[11px] font-bold tracking-wide pointer-events-none">
        <Rotate3d className="w-3.5 h-3.5 animate-spin" style={{ animationDuration: "8s" }} />
        <span>{parsed.provider} • Drag to Rotate 360°</span>
      </div>

      {/* External link shortcut */}
      {parsed.externalUrl && (
        <a
          href={parsed.externalUrl}
          target="_blank"
          rel="noopener noreferrer"
          title="Open 3D model in new tab"
          className="absolute top-3 right-3 z-20 p-2 rounded-full bg-black/65 hover:bg-black/85 text-white/90 hover:text-amber-300 border border-white/15 transition-colors"
        >
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      )}

      {parsed.type === "model-viewer" ? (
        <model-viewer
          src={parsed.src}
          alt={`${productName} 3D model`}
          poster={poster}
          camera-controls
          auto-rotate
          shadow-intensity="1"
          ar
          touch-action="pan-y"
          style={{ width: "100%", height: "100%", backgroundColor: "transparent" }}
        />
      ) : (
        <iframe
          title={`${productName} 3D View`}
          src={parsed.src}
          className="w-full h-full border-0"
          allow="autoplay; fullscreen; xr-spatial-tracking"
          xr-spatial-tracking="true"
          execution-while-out-of-viewport="true"
          execution-while-not-rendered="true"
          web-share="true"
          allowFullScreen
        />
      )}
    </div>
  );
};

export default Product3DViewer;
