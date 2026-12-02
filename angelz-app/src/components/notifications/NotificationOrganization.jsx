import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import useLocale from "../../hooks/useLocale";
import { useQueryClient } from "@tanstack/react-query";
import { FaSpinner, FaTimes } from "react-icons/fa";
import { useNotifications } from "../../api/notification";
import useUserProfile from "../../hooks/useUserProfile";
import {
  useAcceptMissionRequest,
  useRejectMissionRequest,
  useCompleteMission,
  useRejectMissionCompletion,
} from "../../api/mission";
import { formatDateTime } from "../../utils/dateUtils";
import { MISSION_STATUS, MISSION_TYPE } from "../../constant/MISSION_STATUS";

export default function NotificationOrganization({ onClose }) {
  const { t } = useLocale("notifications");
  const ref = useRef(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useUserProfile();
  const [tab, setTab] = useState("all");
  const [loading, setLoading] = useState({ id: null, action: null });
  const [handled, setHandled] = useState([]);
  const [expandedId, setExpandedId] = useState(null);

  const { data: notifications = [], isLoading, refetch } = useNotifications();

  const accept = useAcceptMissionRequest({
    onSettled: () => setLoading({ id: null, action: null }),
  });

  const reject = useRejectMissionRequest({
    onSettled: () => setLoading({ id: null, action: null }),
  });

  const complete = useCompleteMission({
    onSettled: () => setLoading({ id: null, action: null }),
  });

  const rejectCompletion = useRejectMissionCompletion({
    onSettled: () => setLoading({ id: null, action: null }),
  });

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    document.addEventListener("mousedown", handleClickOutside, true);
    return () => document.removeEventListener("mousedown", handleClickOutside, true);
  }, [onClose]);

  const filtered = useMemo(
    () => (tab === "unread" ? notifications.filter((n) => n.status === "unread") : notifications),
    [tab, notifications]
  );

  const handleAction = async (action, n) => {
    const meta = JSON.parse(n.meta || "{}");
    const missionId = meta?.mission_id || meta?.missionId;
    const volunteerId = meta?.volunteer_id || meta?.volunteerId || n.sender_id;

    setLoading({ id: n.id, action });

    try {
      if (action === "accept") await accept.mutateAsync({ missionId, volunteerId });
      if (action === "reject") await reject.mutateAsync({ missionId, volunteerId });
      if (action === "complete") await complete.mutateAsync({ missionId, volunteerId });
      if (action === "reject-completion") await rejectCompletion.mutateAsync({ missionId, volunteerId });

      setHandled((prev) => [...prev, n.id]);

      // Immediately invalidate and refetch all related queries so UI updates in current tab
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["mission"] });
      queryClient.invalidateQueries({ queryKey: ["missions"] });
      queryClient.invalidateQueries({ queryKey: ["orgMissions"] });
    } catch (e) {
      console.error(e);
    } finally {
      setLoading({ id: null, action: null });
    }
  };

  const handleNotificationClick = (n) => {
    try {
      const meta = JSON.parse(n.meta || "{}");
      const missionId = meta?.mission_id || meta?.missionId;
      if (missionId) {
        onClose?.();
        navigate(`/organization/mission/${missionId}`);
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

      <div className="max-h-[360px] overflow-y-auto space-y-0.5 pe-0.5 [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-gray-200">
        {isLoading ? (
          <p className="text-center text-xs text-gray-400 py-6">{t("loading")}</p>
        ) : !filtered.length ? (
          <p className="text-center text-xs text-gray-400 py-8">{t("empty")}</p>
        ) : (
          filtered.map((n) => {
            const done = handled.includes(n.id);
            const busy = (a) => loading.id === n.id && loading.action === a;
            const { date, time } = formatDateTime(n.created_at);
            const isUnread = n.status === "unread";

            return (
              <div
                key={n.id}
                onClick={() => handleNotificationClick(n)}
                className={`group flex items-start gap-2.5 px-2.5 py-2.5 rounded-lg transition-colors duration-150 cursor-pointer ${isUnread
                    ? "bg-blue-50/40 hover:bg-blue-50/70"
                    : "hover:bg-gray-50/90"
                  } ${done ? "opacity-45" : ""}`}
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
                    {n.message}
                  </p>
                  <p className="text-[11px] text-gray-400 mt-1 flex items-center gap-1.5">
                    <span className="capitalize">{date}</span>
                    <span>·</span>
                    <span>{time}</span>
                  </p>

                  {!done ? (
                    <>
                      {n.type === "group_assigned_volunteer" ? (
                        n.group_application_status === "pending" ? (
                          <div className="flex gap-1.5 items-center mt-2">
                            {["accept", "reject"].map((a) => (
                              <button
                                key={a}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleAction(a, n);
                                }}
                                disabled={busy(a)}
                                className={`px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${a === "accept"
                                    ? "bg-blue-600 text-white hover:bg-blue-700"
                                    : "bg-gray-100 hover:bg-gray-200 text-gray-700"
                                  } disabled:opacity-60`}
                              >
                                {busy(a) ? <FaSpinner size={10} className="animate-spin" /> : null}
                                {a === "accept" ? t("actions.accept") : t("actions.reject")}
                              </button>
                            ))}
                          </div>
                        ) : n.group_application_status === "accepted" ? (
                          <span className="inline-block mt-1.5 text-[11px] font-medium text-emerald-600">
                            {t("status.accepted")}
                          </span>
                        ) : n.group_application_status === "rejected" ? (
                          <span className="inline-block mt-1.5 text-[11px] font-medium text-rose-600">
                            {t("status.rejected")}
                          </span>
                        ) : null
                      ) : (
                        n.mission_status === MISSION_STATUS.PENDING && (
                          <div className="flex gap-1.5 mt-2">
                            {["accept", "reject"].map((a) => (
                              <button
                                key={a}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleAction(a, n);
                                }}
                                disabled={busy(a)}
                                className={`px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${a === "accept"
                                    ? "bg-blue-600 text-white hover:bg-blue-700"
                                    : "bg-gray-100 hover:bg-gray-200 text-gray-700"
                                  } disabled:opacity-60`}
                              >
                                {busy(a) ? <FaSpinner size={10} className="animate-spin" /> : null}
                                {a === "accept" ? t("actions.accept") : t("actions.reject")}
                              </button>
                            ))}
                          </div>
                        )
                      )}

                      {n.type === MISSION_TYPE.MISSION_COMPLETION_REQUEST &&
                        n.mission_status === MISSION_STATUS.COMPLETION_REQUESTED && (
                          <div className="flex gap-1.5 mt-2">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAction("complete", n);
                              }}
                              disabled={busy("complete")}
                              className="px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 bg-emerald-600 text-white hover:bg-emerald-700 transition-colors cursor-pointer disabled:opacity-60"
                            >
                              {busy("complete") ? (
                                <FaSpinner size={10} className="animate-spin" />
                              ) : (
                                t("actions.approve")
                              )}
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAction("reject-completion", n);
                              }}
                              disabled={busy("reject-completion")}
                              className="px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 bg-gray-100 text-gray-700 hover:bg-gray-200 transition-colors cursor-pointer disabled:opacity-60"
                            >
                              {busy("reject-completion") ? (
                                <FaSpinner size={10} className="animate-spin" />
                              ) : (
                                t("actions.reject")
                              )}
                            </button>
                          </div>
                        )}
                    </>
                  ) : (
                    <span className="inline-block mt-1.5 text-[11px] text-gray-400 italic">
                      {t("status.handled")}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
