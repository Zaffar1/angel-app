import useLocale from "../../hooks/useLocale";
import { useForm } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import { changePasswordSchema, setPasswordSchema } from "../../schema/auth";
import { useChangePassword } from "../../api/auth";
import useUserProfile from "../../hooks/useUserProfile";
import GoogleAccountBadge, { SOCIAL_PROVIDERS } from "../../components/GoogleAccountBadge";
import Loader from "../../components/Loader";
import { InputField } from "../../components/InputField";
import { ThemeButton } from "../../components/ThemeButton";

function ChangePasswordForm({ hasPassword, t, mutation }) {
    const {
        register,
        handleSubmit,
        reset,
        formState: { errors },
    } = useForm({
        resolver: yupResolver(hasPassword ? changePasswordSchema : setPasswordSchema),
    });

    const onSubmit = (formData) => {
        mutation.mutate(formData, {
            onSuccess: () => reset(),
        });
    };

    return (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {hasPassword && (
                <InputField
                    label={t("changePassword.currentPassword")}
                    type="password"
                    placeholder={t("changePassword.currentPasswordPlaceholder")}
                    {...register("currentPassword")}
                    error={errors.currentPassword?.message}
                />
            )}

            <InputField
                label={t("changePassword.newPassword")}
                type="password"
                placeholder={t("changePassword.newPasswordPlaceholder")}
                {...register("password")}
                error={errors.password?.message}
            />

            <InputField
                label={t("changePassword.confirmPassword")}
                type="password"
                placeholder={t("changePassword.confirmPasswordPlaceholder")}
                {...register("confirmPassword")}
                error={errors.confirmPassword?.message}
            />

            <div className="pt-4">
                <ThemeButton
                    type="submit"
                    isLoading={mutation.isPending}
                    className="w-full"
                >
                    {hasPassword ? t("changePassword.submit") : t("changePassword.setSubmit")}
                </ThemeButton>
            </div>
        </form>
    );
}

export default function ChangePassword() {
    const { t } = useLocale("auth");
    const { user, isLoading } = useUserProfile();
    const mutation = useChangePassword();

    if (isLoading && !user) {
        return <Loader />;
    }

    const hasPassword = !(user?.has_password === false || user?.has_password === 0);
    const isSocialSession = SOCIAL_PROVIDERS.includes(user?.login_method);

    return (
        <div className="max-w-md mx-auto py-10 px-6">
            <div className="glass-card p-8 sm:p-10">
                <h2 className="text-2xl font-bold text-center mb-3">
                    {hasPassword ? t("changePassword.title") : t("changePassword.setTitle")}
                </h2>
                <p className="text-gray-500 text-center mb-6">
                    {hasPassword ? t("changePassword.subtitle") : t("changePassword.setSubtitle")}
                </p>

                {isSocialSession && (
                    <div className="mb-6 flex flex-col items-center gap-1.5 rounded-xl bg-blue-50/70 border border-blue-100 px-4 py-3 text-center">
                        <GoogleAccountBadge user={user} className="justify-center" />
                        {hasPassword && (
                            <p className="text-xs text-gray-600 mt-1">
                                {t("changePassword.googlePasswordSetHint")}
                            </p>
                        )}
                    </div>
                )}

                <ChangePasswordForm
                    key={hasPassword ? "change" : "set"}
                    hasPassword={hasPassword}
                    t={t}
                    mutation={mutation}
                />
            </div>
        </div>
    );
}
