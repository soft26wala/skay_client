import { useEffect, useMemo, useRef, useState } from "react";
import { Box, ExternalLink, Loader, Rotate3d, RotateCcw } from "lucide-react";

const SKETCHFAB_API_SCRIPT =
  "https://static.sketchfab.com/api/sketchfab-viewer-1.12.1.js";

const extractSketchfabUid = (url) => {
  if (!url) return null;
  const match =
    url.match(/sketchfab\.com\/models\/([a-f0-9]{32})/i) ||
    url.match(/sketchfab\.com\/3d-models\/[^/?#]+-([a-f0-9]{32})/i) ||
    url.match(/([a-f0-9]{32})/i);
  return match && match[1] ? match[1] : null;
};

const ensureSketchfabApiLoaded = () =>
  new Promise((resolve, reject) => {
    if (window.Sketchfab) {
      resolve(window.Sketchfab);
      return;
    }

    const existing = document.querySelector(
      `script[src="${SKETCHFAB_API_SCRIPT}"]`
    );
    const startTime = Date.now();

    const interval = setInterval(() => {
      if (window.Sketchfab) {
        clearInterval(interval);
        resolve(window.Sketchfab);
      } else if (Date.now() - startTime > 8000) {
        clearInterval(interval);
        reject(new Error("Sketchfab Viewer API script timed out."));
      }
    }, 100);

    if (!existing) {
      const script = document.createElement("script");
      script.type = "text/javascript";
      script.src = SKETCHFAB_API_SCRIPT;
      script.async = true;
      script.onerror = () => {
        clearInterval(interval);
        reject(new Error("Failed to load Sketchfab Viewer API script."));
      };
      document.head.appendChild(script);
    }
  });

/**
 * Parses a raw 3D model URL or iframe embed snippet into a normalized viewer config.
 * Supports Sketchfab (official Viewer API + oEmbed fallback), direct .glb/.gltf files,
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

  // 3. Sketchfab URLs -> Official Sketchfab Viewer API
  if (trimmed.includes("sketchfab.com") || trimmed.includes("skfb.ly")) {
    const uid = extractSketchfabUid(trimmed);
    if (uid) {
      return {
        type: "sketchfab-api",
        uid,
        src: `https://sketchfab.com/models/${uid}/embed?autostart=1&autospin=0.2&ui_hint=2&ui_theme=dark`,
        provider: "Sketchfab 3D",
        externalUrl: `https://sketchfab.com/models/${uid}`,
        rawUrl: trimmed,
      };
    }

    // Short / custom Sketchfab URL without 32-char UID in slug -> resolve via oEmbed
    return {
      type: "sketchfab-oembed",
      rawUrl: trimmed,
      provider: "Sketchfab 3D",
      externalUrl: trimmed,
    };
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
  const iframeRef = useRef(null);
  const sketchfabApiRef = useRef(null);

  const [resolvedUid, setResolvedUid] = useState(null);
  const [viewerReady, setViewerReady] = useState(false);
  const [useFallbackEmbed, setUseFallbackEmbed] = useState(false);

  // Resolve short Sketchfab / skfb.ly URLs via Sketchfab official oEmbed API if needed
  useEffect(() => {
    setViewerReady(false);
    setUseFallbackEmbed(false);
    sketchfabApiRef.current = null;

    if (!parsed) {
      setResolvedUid(null);
      return;
    }

    if (parsed.type === "sketchfab-api") {
      setResolvedUid(parsed.uid);
      return;
    }

    if (parsed.type === "sketchfab-oembed") {
      let active = true;
      fetch(
        `https://sketchfab.com/oembed?url=${encodeURIComponent(parsed.rawUrl)}`
      )
        .then((res) => res.json())
        .then((data) => {
          if (!active) return;
          const uid = extractSketchfabUid(data?.html || "");
          if (uid) {
            setResolvedUid(uid);
          } else {
            setUseFallbackEmbed(true);
          }
        })
        .catch(() => {
          if (active) setUseFallbackEmbed(true);
        });
      return () => {
        active = false;
      };
    }

    setResolvedUid(null);
  }, [parsed]);

  // Initialize Official Sketchfab Viewer API when UID is available
  useEffect(() => {
    if (!resolvedUid || !iframeRef.current) return;

    let cancelled = false;
    setViewerReady(false);
    setUseFallbackEmbed(false);

    ensureSketchfabApiLoaded()
      .then((Sketchfab) => {
        if (cancelled || !iframeRef.current) return;
        const client = new Sketchfab("1.12.1", iframeRef.current);
        client.init(resolvedUid, {
          autostart: 1,
          autospin: 0.25,
          transparent: 0,
          ui_infos: 0,
          ui_controls: 1,
          ui_stop: 0,
          ui_hint: 2,
          ui_theme: "dark",
          success: (api) => {
            if (cancelled) return;
            sketchfabApiRef.current = api;
            api.start();
            api.addEventListener("viewerready", () => {
              if (!cancelled) setViewerReady(true);
            });
          },
          error: () => {
            if (!cancelled) {
              setUseFallbackEmbed(true);
              setViewerReady(true);
            }
          },
        });
      })
      .catch(() => {
        if (!cancelled) {
          setUseFallbackEmbed(true);
          setViewerReady(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [resolvedUid]);

  const handleResetCamera = () => {
    if (sketchfabApiRef.current?.recenterCamera) {
      sketchfabApiRef.current.recenterCamera();
    }
  };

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

  const isSketchfab =
    parsed.type === "sketchfab-api" || parsed.type === "sketchfab-oembed";

  return (
    <div className="relative w-full h-[380px] sm:h-[440px] rounded-2xl overflow-hidden bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 border border-champagne/30 shadow-inner">
      {/* Top Helper Badge */}
      <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/70 backdrop-blur-md text-amber-300 border border-amber-400/30 text-[11px] font-bold tracking-wide pointer-events-none">
        <Rotate3d
          className="w-3.5 h-3.5 animate-spin"
          style={{ animationDuration: "8s" }}
        />
        <span>{parsed.provider} • Drag to Rotate 360°</span>
      </div>

      {/* Top Right Controls: Reset Camera (Sketchfab API) + External link */}
      <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
        {isSketchfab && viewerReady && sketchfabApiRef.current && (
          <button
            type="button"
            onClick={handleResetCamera}
            title="Reset 3D camera"
            className="p-2 rounded-full bg-black/65 hover:bg-black/85 text-white/90 hover:text-amber-300 border border-white/15 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        )}
        {parsed.externalUrl && (
          <a
            href={parsed.externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Open 3D model in new tab"
            className="p-2 rounded-full bg-black/65 hover:bg-black/85 text-white/90 hover:text-amber-300 border border-white/15 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
      </div>

      {/* Loading overlay while Sketchfab API initializes */}
      {isSketchfab && !viewerReady && !useFallbackEmbed && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-slate-950/80 backdrop-blur-xs text-amber-300 pointer-events-none">
          <Loader className="w-8 h-8 animate-spin mb-2" />
          <span className="text-xs font-bold uppercase tracking-widest text-slate-200">
            Loading 3D Model...
          </span>
        </div>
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
          style={{
            width: "100%",
            height: "100%",
            backgroundColor: "transparent",
          }}
        />
      ) : isSketchfab ? (
        <iframe
          ref={iframeRef}
          title={`${productName} 3D View`}
          src={
            useFallbackEmbed
              ? parsed.src ||
                (resolvedUid
                  ? `https://sketchfab.com/models/${resolvedUid}/embed?autostart=1&autospin=0.2&ui_hint=2&ui_theme=dark`
                  : undefined)
              : undefined
          }
          className="w-full h-full border-0"
          allow="autoplay; fullscreen; xr-spatial-tracking"
          xr-spatial-tracking="true"
          execution-while-out-of-viewport="true"
          execution-while-not-rendered="true"
          web-share="true"
          allowFullScreen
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
