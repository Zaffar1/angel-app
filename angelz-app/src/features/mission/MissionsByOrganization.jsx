import useLocale from "../../hooks/useLocale";
import { useCallback, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import MissionCard from "../../components/mission/missionCard";
import EditMissionButton from "./actions/EditMissionButton";
import DeleteMissionButton from "./actions/DeleteMissionButton";
import { useInfiniteOrganizationMissions } from "../../api/mission";
import useUserProfile from "../../hooks/useUserProfile";
import Loader from "../../components/Loader";
import ErrorState, { getErrorMessage } from "../../components/ErrorState";
import { PAGE_LIMIT } from "../../constant/PAGE_LIMIT";

const MissionsByOrganization = () => {
    const { t } = useLocale("mission");
    const navigate = useNavigate();
    const { user } = useUserProfile();
    const isOrganization = user?.type === "organization";
    const observer = useRef();

    const {
        data,
        fetchNextPage,
        hasNextPage,
        isFetchingNextPage,
        isLoading,
        isError,
        error,
        refetch
    } = useInfiniteOrganizationMissions({ limit: PAGE_LIMIT.LIMIT });

    const lastElementRef = useCallback(node => {
        if (isLoading || isFetchingNextPage) return;
        if (observer.current) observer.current.disconnect();
        observer.current = new IntersectionObserver(entries => {
            if (entries[0].isIntersecting && hasNextPage && !isFetchingNextPage) {
                fetchNextPage();
            }
        });
        if (node) observer.current.observe(node);
    }, [isLoading, isFetchingNextPage, hasNextPage, fetchNextPage]);

    const missions = data?.pages.flatMap(page => page.missions) || [];
    const missionCount = data?.pages[0]?.totalMissions || 0;
    // const organizationName = data?.pages[0]?.organization_name || t("list.orgNameFallback");
    const organizationName = missions[0]?.organization?.company_name || t("list.orgNameFallback");

    if (isLoading && missions.length === 0) return <Loader />;
    console.log('missions', missions);

    if (isError) {
        const rawMessage = getErrorMessage(error);
        const isMissingOrg = rawMessage.toLowerCase().includes("no organization found");
        if (isMissingOrg) {
            return (
                <ErrorState
                    variant="info"
                    title={t("shared:error.orgProfileTitle")}
                    message={t("shared:error.orgProfileMessage")}
                    actionLabel={t("shared:error.completeProfile")}
                    onAction={() => navigate("/organization/edit")}
                />
            );
        }
        return (
            <ErrorState
                message={t("list.loadFailed", { message: rawMessage })}
                onRetry={refetch}
            />
        );
    }

    return (
        <div className="max-w-7xl mx-auto">
            <div className="flex justify-between items-center mb-10">
                <div>
                    <h2 className="text-2xl font-semibold capitalize">{organizationName}</h2>
                    <p className="font-medium text-lg capitalize">{t("list.missionsCount", { count: missionCount })}</p>
                </div>

                {isOrganization && (
                    <Link
                        to="/organization/mission/create"
                        className="text-white text-md hover:bg-blue-600 transition bg-blue-500 rounded-full px-4 py-2 capitalize"
                    >
                        {t("list.createMission")}
                    </Link>
                )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 relative">
                {missions.map((mission, index) => {
                    const content = (
                        <div key={mission?.id} className="relative group">
                            <MissionCard {...mission} />
                            {isOrganization && (
                                <div className="absolute top-0 bottom-0 end-3 flex items-center gap-2 z-0">
                                    <EditMissionButton missionId={mission?.id} status={mission?.status} />
                                    <DeleteMissionButton missionId={mission?.id} />
                                </div>
                            )}
                        </div>
                    );

                    if (missions.length === index + 1) {
                        return <div ref={lastElementRef} key={mission?.id}>{content}</div>;
                    }
                    return content;
                })}
            </div>

            {isFetchingNextPage && (
                <div className="py-10">
                    <Loader fullPage={false} />
                </div>
            )}

            {!hasNextPage && missions.length > 0 && (
                <p className="text-center py-10 text-gray-500 font-medium">
                    {t("list.noMore")}
                </p>
            )}
        </div>
    );
};

export default MissionsByOrganization;
