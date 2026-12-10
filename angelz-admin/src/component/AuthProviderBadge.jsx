import React from "react";
import { FaEnvelope } from "react-icons/fa";

/**
 * Displays the account authentication method (Google Sign-In vs Email & Password) in Admin views.
 */
export default function AuthProviderBadge({ account, className = "" }) {
  if (!account) return null;

  const isGooglePrimary = account.auth_provider === "google";
  const isGoogleLinked = Boolean(account.is_google_linked) || isGooglePrimary;
  const isPasswordNotSet = account.has_password === false || account.has_password === 0;

  if (isGooglePrimary || isGoogleLinked) {
    const label = isGooglePrimary ? "Google Sign-In" : "Email & Google";
    return (
      <span className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
        <span
          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white text-gray-700 border border-gray-200 shadow-xs"
          title={
            isPasswordNotSet
              ? "Signed up with Google (no password set yet)"
              : "Signed in with Google"
          }
        >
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
          <span>{label}</span>
        </span>
        {isPasswordNotSet && (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            Password Not Set
          </span>
        )}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 ${className}`}
    >
      <FaEnvelope className="text-slate-500 text-[11px]" />
      <span>Email &amp; Password</span>
    </span>
  );
}
