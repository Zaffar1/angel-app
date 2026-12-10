import { useCallback } from 'react';
import useLocale from "../../hooks/useLocale";
import { useInfiniteOrganizations } from '../../api/organization'
import OrganizationCard from '../../components/OrganizationCard';
import Loader from '../../components/Loader';
import ErrorState, { getErrorMessage } from '../../components/ErrorState';
import { InfiniteScroll } from '../../components/InfiniteScroll';
import { PAGE_LIMIT } from '../../constant/PAGE_LIMIT';

const OrganizationList = () => {
    const { t } = useLocale('organization');
    const {
        data,
        fetchNextPage,
        hasNextPage,
        isFetchingNextPage,
        isLoading,
        isError,
        error,
        refetch
    } = useInfiniteOrganizations({ limit: PAGE_LIMIT.LIMIT });

    const loadMoreOrgs = useCallback(() => {
        if (hasNextPage && !isFetchingNextPage) {
            fetchNextPage();
        }
    }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

    const organizations = data?.pages.flatMap(page => page.all_orgs) || [];
    const organizationCount = data?.pages[0]?.total || 0;

    if (isLoading && organizations.length === 0) return <Loader />;

    if (isError)
        return (
            <ErrorState
                message={t('list.loadFailed', { message: getErrorMessage(error) })}
                onRetry={refetch}
            />
        );

    return (
        <div className="max-w-7xl mx-auto pb-10">
            <div className="flex justify-between items-center mb-10">
                <div className="">
                    <h2 className="text-2xl font-semibold capitalize">{t('list.title')}</h2>
                    <p className="font-medium text-lg capitalize text-gray-600">{t('list.total', { count: organizationCount })}</p>
                </div>
            </div>

            <InfiniteScroll
                hasMore={hasNextPage}
                loading={isFetchingNextPage}
                onLoadMore={loadMoreOrgs}
                loader={<div className="py-10"><Loader fullPage={false} /></div>}
                endMessage={
                    <div className="text-center py-10 text-gray-500 font-medium">
                        {t('list.noMore')}
                    </div>
                }
            >
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                    {organizations?.map((organization) => (
                        <OrganizationCard key={organization?.id} {...organization} />
                    ))}
                </div>
            </InfiniteScroll>
        </div>
    )
}

export default OrganizationList;
