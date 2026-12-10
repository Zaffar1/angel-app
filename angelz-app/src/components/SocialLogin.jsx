import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { FaBuilding, FaCheckCircle, FaTimes, FaUsers } from "react-icons/fa";
import useLocale from "../hooks/useLocale";
import { useGoogleLogin } from "../api/auth";
import { requestGoogleAccessToken } from "../utils/googleAuthLoader";
import { showError } from "../utils/toast";
import { ThemeButton } from "./ThemeButton";
import GoogleAccountBadge from "./GoogleAccountBadge";

const VALID_SIGNUP_TYPES = ["volunteer_group", "organization"];

export default function SocialLogin({
    selectedType = "",
    requireType = false,
    onMissingType,
}) {
    const { t } = useLocale("auth");
    const googleLogin = useGoogleLogin();
    const [googleBusy, setGoogleBusy] = useState(false);
    const [pendingSignup, setPendingSignup] = useState(null);
    const [accountType, setAccountType] = useState("");
    const [modalTypeError, setModalTypeError] = useState("");

    const hasValidSelectedType = VALID_SIGNUP_TYPES.includes(selectedType);

    const handleGoogleClick = async () => {
        if (googleBusy || googleLogin.isPending) return;

        if (requireType && !hasValidSelectedType) {
            onMissingType?.();
            showError(t("validation.typeRequired"));
            return;
        }

        setGoogleBusy(true);
        try {
            const accessToken = await requestGoogleAccessToken();
            const payload = { access_token: accessToken };
            if (hasValidSelectedType) {
                payload.type = selectedType;
            }

            const result = await googleLogin.mutateAsync(payload);
            if (result?.needsType && result?.pendingToken) {
                setAccountType(hasValidSelectedType ? selectedType : "");
                setModalTypeError("");
                setPendingSignup({
                    provider: "google",
                    pendingToken: result.pendingToken,
                    googleProfile: result.googleProfile || {},
                });
            }
        } catch (err) {
            // Errors from googleLogin mutation already display a toast inside onError
            if (!err?.response) {
                showError(err?.message || t("toast.loginFailed"));
            }
        } finally {
            setGoogleBusy(false);
        }
    };

    const handleCompleteGoogleSignup = async (e) => {
        e.preventDefault();
        if (!VALID_SIGNUP_TYPES.includes(accountType)) {
            const errMsg = t("validation.typeRequired");
            setModalTypeError(errMsg);
            showError(errMsg);
            return;
        }
        if (!pendingSignup?.pendingToken) return;

        try {
            await googleLogin.mutateAsync({
                pendingToken: pendingSignup.pendingToken,
                type: accountType,
            });
            setPendingSignup(null);
            setModalTypeError("");
        } catch {
            // Handled by useGoogleLogin onError toast
        }
    };

    const providers = [
        {
            id: "google",
            name: "Google",
            icon: "https://img.icons8.com/?size=100&id=JvOSspDsPpwP&format=png&color=000000",
        },
        {
            id: "apple",
            name: "Apple",
            icon: "https://img.icons8.com/?size=100&id=890&format=png&color=000000",
        },
        {
            id: "facebook",
            name: "Facebook",
            icon: "https://img.icons8.com/?size=100&id=uLWV5A9vXIPu&format=png&color=000000",
        },
    ];

    const roleOptions = [
        {
            value: "volunteer_group",
            label: t("register.typeVolunteerGroup"),
            description: t("social.typeVolunteerGroupDesc"),
            icon: FaUsers,
        },
        {
            value: "organization",
            label: t("register.typeOrganization"),
            description: t("social.typeOrganizationDesc"),
            icon: FaBuilding,
        },
    ];

    const isLoadingGoogle = googleBusy || googleLogin.isPending;

    useEffect(() => {
        if (!pendingSignup) return;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            document.body.style.overflow = previousOverflow;
        };
    }, [pendingSignup]);

    const profileName = [
        pendingSignup?.googleProfile?.name,
        pendingSignup?.googleProfile?.last_name,
    ]
        .filter(Boolean)
        .join(" ")
        .trim();
    const profileInitial = (profileName || pendingSignup?.googleProfile?.email || "U")
        .charAt(0)
        .toUpperCase();

    return (
        <>
            <div className="flex justify-center space-x-4 mt-6">
                {providers.map((provider) => {
                    const isGoogle = provider.id === "google";
                    return (
                        <button
                            key={provider.id}
                            type="button"
                            disabled={isGoogle && isLoadingGoogle}
                            title={t("social.loginWith", { provider: provider.name })}
                            aria-label={t("social.loginWith", { provider: provider.name })}
                            className="border p-2 rounded-lg hover:shadow flex items-center justify-center disabled:opacity-60 transition-shadow cursor-pointer"
                            onClick={() => {
                                if (isGoogle) {
                                    handleGoogleClick();
                                } else {
                                    showError(t("social.comingSoon", { provider: provider.name }));
                                }
                            }}
                        >
                            {isGoogle && isLoadingGoogle ? (
                                <span className="h-6 w-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                            ) : (
                                <img src={provider.icon} alt={provider.name} className="h-6 w-6" />
                            )}
                        </button>
                    );
                })}
            </div>

            {pendingSignup &&
                createPortal(
                    <div className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-sm flex items-center justify-center p-4">
                        <form
                            onSubmit={handleCompleteGoogleSignup}
                            className="relative bg-white rounded-3xl shadow-2xl border border-indigo-100/90 ring-4 ring-white/40 max-w-lg w-full p-6 sm:p-8 space-y-5"
                            noValidate
                        >
                            <button
                                type="button"
                                aria-label={t("social.cancel")}
                                onClick={() => {
                                    setPendingSignup(null);
                                    setModalTypeError("");
                                }}
                                className="absolute top-4 end-4 p-2 rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
                            >
                                <FaTimes className="w-4 h-4" />
                            </button>

                            <div className="text-center space-y-2.5 pt-1">
                                <div className="flex justify-center">
                                    <GoogleAccountBadge
                                        provider={pendingSignup.provider || "google"}
                                        label={t("social.signingUpWith", { provider: "Google" })}
                                    />
                                </div>
                                <h3 className="text-2xl font-bold text-gray-900">
                                    {t("social.completeSignupTitle")}
                                </h3>
                                <p className="text-sm text-gray-500">
                                    {t("social.completeSignupSubtitle", {
                                        email: pendingSignup.googleProfile?.email || "",
                                    })}
                                </p>
                            </div>

                            {pendingSignup.googleProfile?.email && (
                                <div className="flex items-center gap-3 rounded-xl bg-gradient-to-r from-indigo-50/80 via-blue-50/70 to-fuchsia-50/70 border border-indigo-100/80 px-4 py-3">
                                    {pendingSignup.googleProfile?.image ? (
                                        <img
                                            src={pendingSignup.googleProfile.image}
                                            alt={profileName || pendingSignup.googleProfile.email}
                                            className="w-10 h-10 rounded-full object-cover border-2 border-white shadow-xs shrink-0"
                                            referrerPolicy="no-referrer"
                                        />
                                    ) : (
                                        <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-blue-500 to-indigo-500 text-white font-semibold flex items-center justify-center shrink-0">
                                            {profileInitial}
                                        </div>
                                    )}
                                    <div className="min-w-0 text-start">
                                        {profileName && (
                                            <p className="text-sm font-semibold text-gray-900 truncate">
                                                {profileName}
                                            </p>
                                        )}
                                        <p dir="ltr" className="text-xs text-gray-500 truncate rtl:text-end">
                                            {pendingSignup.googleProfile.email}
                                        </p>
                                    </div>
                                </div>
                            )}

                            <div>
                                <label className="block text-gray-700 text-sm font-semibold mb-2">
                                    {t("register.selectTypeLabel")} <span className="text-red-500">*</span>
                                </label>
                                <div
                                    role="radiogroup"
                                    aria-label={t("register.selectTypeLabel")}
                                    className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                                >
                                    {roleOptions.map((option) => {
                                        const Icon = option.icon;
                                        const isSelected = accountType === option.value;
                                        return (
                                            <button
                                                key={option.value}
                                                type="button"
                                                role="radio"
                                                aria-checked={isSelected}
                                                onClick={() => {
                                                    setAccountType(option.value);
                                                    setModalTypeError("");
                                                }}
                                                className={`relative text-start rounded-xl border p-4 transition-all cursor-pointer flex flex-col gap-2 ${
                                                    isSelected
                                                        ? "border-blue-500 bg-blue-50/70 ring-2 ring-blue-500/20 shadow-xs"
                                                        : modalTypeError
                                                            ? "border-red-300 bg-white hover:border-blue-300 hover:bg-blue-50/30"
                                                            : "border-gray-200 bg-white hover:border-blue-300 hover:bg-blue-50/30"
                                                }`}
                                            >
                                                <div className="flex items-center justify-between w-full">
                                                    <span
                                                        className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
                                                            isSelected
                                                                ? "bg-blue-500 text-white"
                                                                : "bg-gray-100 text-gray-600"
                                                        }`}
                                                    >
                                                        <Icon className="w-4 h-4" />
                                                    </span>
                                                    {isSelected && (
                                                        <FaCheckCircle className="w-4 h-4 text-blue-500" />
                                                    )}
                                                </div>
                                                <div>
                                                    <p className="text-sm font-semibold text-gray-900">
                                                        {option.label}
                                                    </p>
                                                    <p className="text-xs text-gray-500 mt-0.5 leading-snug">
                                                        {option.description}
                                                    </p>
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                                {modalTypeError && (
                                    <p className="text-red-500 text-sm mt-2">{modalTypeError}</p>
                                )}
                            </div>

                            <div className="flex gap-3 pt-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setPendingSignup(null);
                                        setModalTypeError("");
                                    }}
                                    className="flex-1 py-2.5 px-4 rounded-lg border border-gray-200 bg-white text-gray-700 font-medium hover:bg-gray-50 transition-colors cursor-pointer"
                                >
                                    {t("social.cancel")}
                                </button>
                                <div className="flex-1">
                                    <ThemeButton
                                        type="submit"
                                        isLoading={googleLogin.isPending}
                                    >
                                        {t("social.continue")}
                                    </ThemeButton>
                                </div>
                            </div>
                        </form>
                    </div>,
                    document.body
                )}
        </>
    );
}
