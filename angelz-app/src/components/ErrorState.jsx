import { useNavigate } from "react-router-dom";
import { FaArrowLeft, FaExclamationTriangle, FaInfoCircle, FaRedo } from "react-icons/fa";
import useLocale from "../hooks/useLocale";
import { ThemeButton } from "./ThemeButton";

/**
 * Extracts a clean human-readable message from an Axios/React-Query error or string.
 */
export function getErrorMessage(error, fallback = "") {
  if (!error) return fallback;
  if (typeof error === "string") return error;
  return error?.response?.data?.message || error?.message || fallback;
}

/**
 * Theme-matched glass-card error/action state for page and section load failures.
 */
export default function ErrorState({
  title,
  message,
  onRetry,
  isRetrying = false,
  actionLabel,
  onAction,
  showBack = true,
  variant = "error", // "error" | "info"
  compact = false,
}) {
  const navigate = useNavigate();
  const { t } = useLocale("shared");

  const isInfo = variant === "info";
  const Icon = isInfo ? FaInfoCircle : FaExclamationTriangle;
  const resolvedTitle = title || t("error.title");
  const resolvedMessage = message || t("error.defaultMessage");

  return (
    <div className={compact ? "py-6 px-4" : "py-10 px-4"}>
      <div className="glass-card max-w-lg mx-auto p-6 sm:p-8 text-center space-y-4">
        <div
          className={`w-14 h-14 mx-auto rounded-2xl flex items-center justify-center border shadow-xs ${
            isInfo
              ? "bg-blue-50 text-blue-500 border-blue-100"
              : "bg-rose-50 text-rose-500 border-rose-100"
          }`}
        >
          <Icon className="w-6 h-6" aria-hidden="true" />
        </div>

        <div className="space-y-1.5">
          <h3 className="text-xl font-bold text-gray-900">{resolvedTitle}</h3>
          <p className="text-sm text-gray-600 leading-relaxed max-w-md mx-auto">
            {resolvedMessage}
          </p>
        </div>

        {(onAction || onRetry || showBack) && (
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {showBack && (
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg border border-gray-200 bg-white text-gray-700 text-sm font-medium hover:bg-gray-50 transition-colors cursor-pointer"
              >
                <FaArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" aria-hidden="true" />
                <span>{t("error.goBack")}</span>
              </button>
            )}

            {onRetry && !onAction && (
              <ThemeButton
                type="button"
                fullWidth={false}
                isLoading={isRetrying}
                onClick={onRetry}
                className="text-sm"
              >
                <FaRedo className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t("error.retry")}</span>
              </ThemeButton>
            )}

            {onAction && actionLabel && (
              <ThemeButton
                type="button"
                fullWidth={false}
                onClick={onAction}
                className="text-sm"
              >
                <span>{actionLabel}</span>
              </ThemeButton>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
