import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { toast } from "react-toastify";
import { axiosInstance } from "../../lib/axios";
import { googleLogin } from "../../store/slices/authSlice";

const PLACEHOLDER_ID = "your_google_client_id";

const getInitialClientId = () => {
  const envId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || "").trim();
  if (!envId || envId === PLACEHOLDER_ID) return "";
  return envId;
};

let cachedClientId = getInitialClientId();

const ensureGsiScriptLoaded = () =>
  new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) {
      resolve(window.google);
      return;
    }

    const existing = document.querySelector(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    const startTime = Date.now();

    const checkInterval = setInterval(() => {
      if (window.google?.accounts?.oauth2) {
        clearInterval(checkInterval);
        resolve(window.google);
      } else if (Date.now() - startTime > 8000) {
        clearInterval(checkInterval);
        reject(new Error("Google Sign-In script failed to load. Please refresh the page."));
      }
    }, 100);

    if (!existing) {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.onerror = () => {
        clearInterval(checkInterval);
        reject(new Error("Unable to load Google Sign-In script."));
      };
      document.head.appendChild(script);
    }
  });

const GoogleSignInButton = ({
  label = "Continue with Google",
  closePopup = true,
  onSuccess,
  className = "",
}) => {
  const dispatch = useDispatch();
  const [clientId, setClientId] = useState(cachedClientId);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (cachedClientId) {
      setClientId(cachedClientId);
      return;
    }

    let isMounted = true;
    axiosInstance
      .get("/auth/google/config")
      .then((res) => {
        const serverId = (res.data?.clientId || "").trim();
        if (serverId && serverId !== PLACEHOLDER_ID) {
          cachedClientId = serverId;
          if (isMounted) setClientId(serverId);
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, []);

  const handleGoogleClick = async () => {
    if (isLoading) return;

    let activeClientId = clientId || cachedClientId;
    if (!activeClientId) {
      try {
        const res = await axiosInstance.get("/auth/google/config");
        const serverId = (res.data?.clientId || "").trim();
        if (serverId && serverId !== PLACEHOLDER_ID) {
          activeClientId = serverId;
          cachedClientId = serverId;
          setClientId(serverId);
        }
      } catch (_) {}
    }

    if (!activeClientId) {
      toast.error(
        "Google Client ID is not configured yet. Please add GOOGLE_CLIENT_ID in server/.env or VITE_GOOGLE_CLIENT_ID in client/.env."
      );
      return;
    }

    setIsLoading(true);
    try {
      const google = await ensureGsiScriptLoaded();
      const tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: activeClientId,
        scope: "openid email profile",
        callback: async (tokenResponse) => {
          if (tokenResponse?.error || !tokenResponse?.access_token) {
            setIsLoading(false);
            if (tokenResponse?.error !== "popup_closed_by_user") {
              toast.error("Google sign-in was cancelled or failed.");
            }
            return;
          }

          try {
            const actionResult = await dispatch(
              googleLogin({
                access_token: tokenResponse.access_token,
                closePopup,
              })
            );
            if (
              actionResult.meta?.requestStatus === "fulfilled" &&
              typeof onSuccess === "function"
            ) {
              onSuccess(actionResult.payload);
            }
          } finally {
            setIsLoading(false);
          }
        },
        error_callback: () => {
          setIsLoading(false);
          toast.error("Google sign-in popup was closed or blocked.");
        },
      });

      tokenClient.requestAccessToken({ prompt: "select_account" });
    } catch (err) {
      setIsLoading(false);
      toast.error(err.message || "Google Sign-In could not be started.");
    }
  };

  return (
    <button
      type="button"
      onClick={handleGoogleClick}
      disabled={isLoading}
      className={`w-full py-3.5 px-4 bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800 border-2 border-slate-300 dark:border-champagne/40 rounded-xl font-bold text-sm text-slate-900 dark:text-white shadow-sm hover:shadow-md transition-all flex items-center justify-center gap-3 disabled:opacity-60 ${className}`}
    >
      {isLoading ? (
        <>
          <div className="w-4 h-4 border-2 border-slate-700 dark:border-champagne border-t-transparent rounded-full animate-spin" />
          <span>Connecting with Google...</span>
        </>
      ) : (
        <>
          <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
            />
          </svg>
          <span>{label}</span>
        </>
      )}
    </button>
  );
};

export default GoogleSignInButton;
