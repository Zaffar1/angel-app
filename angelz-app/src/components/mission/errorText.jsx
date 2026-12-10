import useLocale from "../../hooks/useLocale";
import ErrorState from "../ErrorState";

const ErrorText = ({ message, onRetry }) => {
    const { t } = useLocale("mission");
    return (
        <ErrorState
            message={t("error.loadFailedOne", { message })}
            onRetry={onRetry}
        />
    );
};

export { ErrorText };