import { FaApple, FaFacebook } from "react-icons/fa";
import useLocale from "../hooks/useLocale";

export const SOCIAL_PROVIDERS = ["google", "apple", "facebook"];

const PROVIDER_LABELS = {
  google: "Google",
  apple: "Apple",
  facebook: "Facebook",
};

function ProviderIcon({ provider }) {
  if (provider === "apple") {
    return <FaApple className="w-3.5 h-3.5 text-gray-900 shrink-0" aria-hidden="true" />;
  }
  if (provider === "facebook") {
    return <FaFacebook className="w-3.5 h-3.5 text-[#1877F2] shrink-0" aria-hidden="true" />;
  }
  return (
    <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.86c2.26-2.08 3.58-5.15 3.58-8.85z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.86-3c-1.07.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.28v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.57.37-2.29v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l3.99-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l3.99 3.1c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

/**
 * Displays the active social sign-in/sign-up badge ONLY when the user authenticated
 * via a social provider for the current session (or when an explicit `provider` prop is passed).
 */
export default function GoogleAccountBadge({ user, provider = null, label = null, className = "" }) {
  const { t } = useLocale("common");
  const activeProvider = provider || user?.login_method || null;

  if (!SOCIAL_PROVIDERS.includes(activeProvider)) {
    return null;
  }

  const providerName = PROVIDER_LABELS[activeProvider] || activeProvider;
  const text = label || t("nav.signedInWith", { provider: providerName });
  const isPasswordNotSet =
    !provider && (user?.has_password === false || user?.has_password === 0);

  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-white/95 text-gray-700 border border-gray-200 shadow-xs">
        <ProviderIcon provider={activeProvider} />
        <span>{text}</span>
      </span>
      {isPasswordNotSet && (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
          {t("nav.passwordNotSet")}
        </span>
      )}
    </span>
  );
}
