import React from "react";
import { useParams } from "react-router-dom";
import useLocale from "../../hooks/useLocale";
import {
    VolunteerProfileHeader,
    VolunteerProfileInfo,
    VolunteerProfileTabs,
} from "../../components/volunteer";
import useUserProfile from "../../hooks/useUserProfile";
import { useGetVolunteerDetail } from "../../api/volunteer";
import Loader from "../../components/Loader";
import ErrorState, { getErrorMessage } from "../../components/ErrorState";

const VolunteerDetail = () => {
    const { t } = useLocale("volunteer");
    const { id } = useParams();
    const { user, isLoading: profileLoading } = useUserProfile();
    const {
        data: volunteerData,
        isLoading: volunteerLoading,
        isError,
        error,
        refetch,
    } = useGetVolunteerDetail(id);

    const isViewingOther = Boolean(id);
    const volunteer = isViewingOther ? volunteerData : user;
    const isLoading = isViewingOther ? volunteerLoading : profileLoading;

    if (isLoading) return <Loader />

    if (isError)
        return (
            <ErrorState
                message={t("profile.failedToLoad", { message: getErrorMessage(error) })}
                onRetry={refetch}
            />
        );

    if (!volunteer) return null;

    return (
        <div className="max-w-7xl mx-auto space-y-6">
            <div className="glass-card p-4 sm:p-6 flex flex-col relative">
                <VolunteerProfileHeader volunteer={volunteer} />
                <VolunteerProfileInfo volunteer={volunteer} showAuthBadge={!isViewingOther} />
            </div>
            <VolunteerProfileTabs volunteer={volunteer} />
        </div>
    );
};

export default VolunteerDetail;
