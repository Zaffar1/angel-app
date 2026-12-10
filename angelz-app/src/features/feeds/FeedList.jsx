
import { useCallback } from "react";
import useLocale from "../../hooks/useLocale";
import { useInfiniteFeeds } from "../../api/mission";
import Loader from "../../components/Loader";
import ErrorState, { getErrorMessage } from "../../components/ErrorState";
import FeedCardComponent from "../../components/FeedCardComponent";
import PostCard from "../../components/PostCard";
import { InfiniteScroll } from "../../components/InfiniteScroll";
import { PAGE_LIMIT } from "../../constant/PAGE_LIMIT";
import { parseDate } from "../../utils/dateUtils";

export default function FeedList() {
    const { t } = useLocale("feed");
    const {
        data,
        fetchNextPage,
        hasNextPage,
        isFetchingNextPage,
        isLoading,
        isError,
        error,
        refetch,
    } = useInfiniteFeeds({ limit: PAGE_LIMIT.LIMIT });

    const loadMore = useCallback(() => {
        if (hasNextPage && !isFetchingNextPage) fetchNextPage();
    }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

    const feeds = data?.pages.flatMap(page => page.feeds ?? []) || [];
    const posts = data?.pages.flatMap(page => page["all-posts"] ?? []) || [];

    const combined = [
        ...feeds.map(f => ({ ...f, _type: "mission" })),
        ...posts.map(p => ({ ...p, _type: "post" })),
    ].sort((a, b) => {
        const dateA = parseDate(a.created_at || a.start_time)?.getTime() || 0;
        const dateB = parseDate(b.created_at || b.start_time)?.getTime() || 0;
        return dateB - dateA;
    });

    if (isLoading && !combined.length) return <Loader />;

    if (isError)
        return (
            <ErrorState
                message={t("list.failed", { message: getErrorMessage(error) })}
                onRetry={refetch}
            />
        );

    return (
        <div className="max-w-7xl mx-auto pb-10">
            <h1 className="ms-4 text-lg sm:text-xl font-semibold text-gray-700 mb-6">
                {t("list.title")}
            </h1>
            <InfiniteScroll
                hasMore={hasNextPage}
                loading={isFetchingNextPage}
                onLoadMore={loadMore}
                loader={<div className="py-10"><Loader fullPage={false} /></div>}
                endMessage={
                    <div className="text-center py-10 text-gray-500 font-medium">
                        {t("list.noMore")}
                    </div>
                }
            >
                <div className="max-w-xl mx-auto space-y-6">
                    {combined.map((item, i) =>
                        item._type === "post" ? (
                            <PostCard key={`post-${item.id ?? i}`} {...item} />
                        ) : (
                            <FeedCardComponent key={`feed-${item.id ?? i}`} {...item} />
                        )
                    )}
                </div>
            </InfiniteScroll>
        </div>
    );
}
