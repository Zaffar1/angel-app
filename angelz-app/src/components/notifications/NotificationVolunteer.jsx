import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import useLocale from "../../hooks/useLocale";
import { useQueryClient } from "@tanstack/react-query";
import { FaSpinner, FaTimes } from "react-icons/fa";
import { useNotifications } from "../../api/notification";
import {
  useStartMission,
  useCompletionRequest,
  useJoinOrganization,
  useRejectOrganizationInvite,
} from "../../api/mission";
import { useUpdateGroupVolunteerMissionStatus } from "../../api/volunteerGroup";
import { formatDateTime, formatDateTimeWithLocalTime } from "../../utils/dateUtils";
import { MISSION_STATUS, MISSION_TYPE } from "../../constant/MISSION_STATUS";
import useUserProfile from "../../hooks/useUserProfile";

export default function NotificationVolunteer({ onClose }) {
  const { t } = useLocale("notifications");
  const ref = useRef(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("all");
  const [loading, setLoading] = useState(null);
  const [expandedId, setExpandedId] = useState(null);
  const { user } = useUserProfile();

  const { data: notifications = [], isLoading, markAllAsRead, refetch } = useNotifications();

  const updateGroupStatus = useUpdateGroupVolunteerMissionStatus();

  const scheduledMissionIds = useMemo(() => {
    const ids = new Set();
    notifications.forEach((n) => {
      if (n.type === MISSION_TYPE.MISSION_SCHEDULED) {
        try {
          const meta = JSON.parse(n.meta || "{}");
          const mId = meta?.missionId || meta?.mission_id;
          if (mId) ids.add(mId);
        } catch (e) { }
      }
    });
    return ids;
  }, [notifications]);

  const startMission = useStartMission();
  const requestCompletion = useCompletionRequest();
  const joinOrganization = useJoinOrganization();
  const rejectOrganization = useRejectOrganizationInvite();

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    document.addEventListener("mousedown", handleClickOutside, true);
    return () => document.removeEventListener("mousedown", handleClickOutside, true);
  }, [onClose]);

  useEffect(() => {
    if (notifications.length) {
      markAllAsRead();
    }
  }, [notifications.length]);

  const filtered = useMemo(
    () => (tab === "unread" ? notifications.filter((n) => n.status === "unread") : notifications),
    [tab, notifications]
  );

  const ACTIONS = {
    [MISSION_STATUS.PROCESS]: {
      labelKey: "actions.startMission",
      run: (mission_id, volunteer_id) =>
        startMission.mutateAsync({ mission_id, volunteer_id }),
    },
    [MISSION_STATUS.INPROGRESS]: {
      labelKey: "actions.submitCompletion",
      run: (mission_id) => requestCompletion.mutateAsync(mission_id),
    },
    [MISSION_STATUS.COMPLETION_REQUESTED]: {
      labelKey: "actions.submitCompletion",
      run: (mission_id) => requestCompletion.mutateAsync(mission_id),
    },
  };

  const handleAction = async (n, actionType = "join") => {
    const meta = JSON.parse(n.meta || "{}");
    const missionId = meta?.missionId || meta?.mission_id;
    const volunteerId = meta?.volunteer_id || meta?.volunteerId;
    setLoading(n.id);

    try {
      if (n.type === MISSION_TYPE.ORGANIZATION_INVITATION) {
        const orgId = meta.organization_id || n.organization_id || n.sender_id;
        if (!orgId) throw new Error("Organization ID not found");

        if (actionType === "join") {
          await joinOrganization.mutateAsync(orgId);
        } else {
          await rejectOrganization.mutateAsync(orgId);
        }
        return;
      }

      if (user?.type === "volunteer_group") {
        await updateGroupStatus.mutateAsync({
          mission_id: Number(missionId),
          volunteer_id: volunteerId ? Number(volunteerId) : undefined,
          status: "completed"
        });
        return;
      }

      let action;
      if (user?.type === "volunteer") {
        const volStatus = n.volunteer_mission_status || "pending";
        if (volStatus === "pending") {
          action = {
            labelKey: "actions.startMission",
            run: (mId) => startMission.mutateAsync({ mission_id: mId, volunteer_id: user.id })
          };
        } else if (volStatus === "in_progress") {
          action = {
            labelKey: "actions.submitCompletion",
            run: (mId) => requestCompletion.mutateAsync(mId)
          };
        }
      } else {
        action = ACTIONS[n.mission_status] || ACTIONS[MISSION_STATUS.COMPLETION_REQUESTED];
      }

      if (!action) return;

      await action.run(missionId, n.sender_id);
    } finally {
      setLoading(null);
      // Immediately invalidate and refetch all related queries so UI updates in current tab
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["mission"] });
      queryClient.invalidateQueries({ queryKey: ["missions"] });
      queryClient.invalidateQueries({ queryKey: ["orgMissions"] });
    }
  };

  const handleNotificationClick = (n) => {
    try {
      const meta = JSON.parse(n.meta || "{}");
      const missionId = meta?.missionId || meta?.mission_id;
      if (missionId) {
        onClose?.();
        navigate(`/${user?.type || "volunteer"}/mission/${missionId}`);
        return;
      }
    } catch (e) { }
    setExpandedId(expandedId === n.id ? null : n.id);
  };

  return (
    <div
      ref={ref}
      className="fixed md:absolute top-[75px] md:top-auto start-4 md:start-auto end-4 md:end-0 mt-2 w-auto md:w-[380px] bg-white rounded-xl shadow-[0_10px_35px_-5px_rgba(0,0,0,0.08)] p-3 z-50 animate-fadeIn"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Tabs & Close */}
      <div className="flex items-center justify-between mb-2.5 px-0.5">
        <div className="inline-flex bg-gray-100/80 p-0.5 rounded-lg gap-0.5">
          {["all", "unread"].map((tabKey) => (
            <button
              key={tabKey}
              onClick={() => setTab(tabKey)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors duration-150 cursor-pointer ${tab === tabKey
                  ? "bg-white text-gray-900"
                  : "text-gray-500 hover:text-gray-800"
                }`}
            >
              {t(`tabs.${tabKey}`)}
            </button>
          ))}
        </div>
        <button
          onClick={onClose}
          aria-label={t("close")}
          className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors cursor-pointer"
        >
          <FaTimes className="text-xs" />
        </button>
      </div>

      {/* Notifications */}
      <div className="max-h-[360px] overflow-y-auto space-y-0.5 pe-0.5 [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-gray-200">
        {isLoading ? (
          <p className="text-xs text-center text-gray-400 py-6">{t("loading")}</p>
        ) : !filtered.length ? (
          <p className="text-xs text-center text-gray-400 py-8">{t("empty")}</p>
        ) : (
          (() => {
            const seenMissionActions = new Set();
            return filtered.map((n) => {
              const isVolunteer = user?.type === "volunteer";
              const isVolunteerGroup = user?.type === "volunteer_group";
              const meta = JSON.parse(n.meta || "{}");
              const missionId = meta?.missionId || meta?.mission_id;
              const volunteerId = meta?.volunteerId || meta?.volunteer_id;
              const { date, time } = formatDateTime(n.created_at);

              let action = null;
              if (isVolunteer) {
                const volStatus = n.volunteer_mission_status;
                if (volStatus === "pending") {
                  action = {
                    labelKey: "actions.startMission",
                    run: (mId) => startMission.mutateAsync({ mission_id: mId, volunteer_id: user.id })
                  };
                } else if (volStatus === "in_progress") {
                  action = {
                    labelKey: "actions.submitCompletion",
                    run: (mId) => requestCompletion.mutateAsync(mId)
                  };
                }
              } else if (isVolunteerGroup) {
                action = null;
              } else {
                action = ACTIONS[n.mission_status];
              }

              let shouldShowAction = false;

              if (action && missionId && !seenMissionActions.has(missionId)) {
                if (isVolunteer) {
                  // Volunteer sees button if mission is not completed or scheduled
                  if (
                    n.mission_status !== MISSION_STATUS.COMPLETED &&
                    n.mission_status !== "completed" &&
                    n.mission_status !== MISSION_STATUS.SCHEDULED &&
                    n.mission_status !== "scheduled"
                  ) {
                    const volStatus = n.volunteer_mission_status;
                    if (
                      (volStatus === "pending" && (
                        n.type === MISSION_TYPE.MISSION_SCHEDULED ||
                        (n.type === MISSION_TYPE.MISSION_ACCEPTED && !scheduledMissionIds.has(missionId)) ||
                        n.mission_status === MISSION_STATUS.PROCESS
                      )) ||
                      volStatus === "in_progress"
                    ) {
                      shouldShowAction = true;
                      seenMissionActions.add(missionId);
                    }
                  }
                }
              }

              const isUnread = n.status === "unread";

              return (
                <div
                  key={n.id}
                  onClick={() => handleNotificationClick(n)}
                  className={`group flex items-start gap-2.5 px-2.5 py-2.5 rounded-lg transition-colors duration-150 cursor-pointer ${isUnread
                      ? "bg-blue-50/40 hover:bg-blue-50/70"
                      : "hover:bg-gray-50/90"
                    } ${loading === n.id ? "opacity-50" : ""}`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${isUnread ? "bg-blue-600" : "bg-transparent"
                      }`}
                  />

                  <div className="flex-1 min-w-0">
                    <p
                      className={`text-[13px] leading-[1.45] break-words transition-colors ${isUnread ? "font-medium text-gray-900" : "font-normal text-gray-700 group-hover:text-gray-900"
                        } ${expandedId === n.id ? "" : "line-clamp-3"}`}
                    >
                      {(() => {
                        if (
                          n.type === MISSION_TYPE.MISSION_SCHEDULED &&
                          meta?.startTime &&
                          typeof n.message === "string" &&
                          n.message.includes("is scheduled to start at ")
                        ) {
                          const { date: localStartDate, time: localStartTime } =
                            formatDateTimeWithLocalTime(meta.startTime);
                          if (localStartDate && localStartTime) {
                            const prefix = n.message.split("is scheduled to start at ")[0];
                            return `${prefix}is scheduled to start at ${localStartDate}, ${localStartTime}.`;
                          }
                        }
                        return n.message;
                      })()}
                    </p>
                    <p className="text-[11px] text-gray-400 mt-1 flex items-center gap-1.5">
                      <span className="capitalize">{date}</span>
                      <span>·</span>
                      <span>{time}</span>
                    </p>

                    {(n.type === MISSION_TYPE.ORGANIZATION_INVITATION || shouldShowAction) && (
                      <div className="flex gap-1.5 items-center mt-2">
                        {/* ORGANIZATION INVITE */}
                        {n.type === MISSION_TYPE.ORGANIZATION_INVITATION && (
                          <>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAction(n, "join");
                              }}
                              disabled={loading === n.id}
                              className="px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 bg-blue-600 text-white hover:bg-blue-700 transition-colors cursor-pointer disabled:opacity-60"
                            >
                              {loading === n.id ? (
                                <FaSpinner className="animate-spin" size={10} />
                              ) : (
                                t("actions.join")
                              )}
                            </button>

                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAction(n, "reject");
                              }}
                              disabled={loading === n.id}
                              className="px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 bg-gray-100 text-gray-700 hover:bg-gray-200 transition-colors cursor-pointer disabled:opacity-60"
                            >
                              {t("actions.reject")}
                            </button>
                          </>
                        )}

                        {/* MISSION ACTION */}
                        {shouldShowAction && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAction(n);
                            }}
                            disabled={loading === n.id}
                            className="px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 bg-blue-600 text-white hover:bg-blue-700 transition-colors cursor-pointer disabled:opacity-60"
                          >
                            {loading === n.id ? (
                              <FaSpinner className="animate-spin" size={10} />
                            ) : (
                              t(action.labelKey)
                            )}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            });
          })()
        )}
      </div>
    </div>
  );
}
