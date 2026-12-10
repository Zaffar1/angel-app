import { useEffect } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import api, { clearPendingGetRequests } from './client';
import { queryClient } from '../app/queryClient';
import { showSuccess, showError } from '../utils/toast';
import { useDispatch, useSelector } from 'react-redux';
import i18n from '../i18n';
import { clearCredentials, setCredentials } from '../features/auth/authSlice';

/**
 * Reset any previous user's cached state before activating the newly authenticated session.
 */
function activateAuthSession(dispatch, data) {
    const token = data?.token || null;
    const user = data?.user || null;

    clearPendingGetRequests();
    queryClient.clear();

    if (token && user?.type !== 'admin') {
        localStorage.setItem('token', token);
        if (user) {
            queryClient.setQueryData(['userProfile', token], user);
        }
        dispatch(setCredentials({ token, user }));
    } else {
        localStorage.removeItem('token');
        dispatch(clearCredentials());
    }
}

export function useLogin(options = {}) {
    const dispatch = useDispatch();

    return useMutation({
        mutationFn: async (payload) => {
            const { data } = await api.post('/users/login', {
                ...payload,
                portal: 'webapp',
            });
            if (data?.user?.type === 'admin' || data?.userType === 'admin') {
                throw new Error(i18n.t('auth:toast.invalidUser'));
            }
            return data;
        },
        onSuccess: (data) => {
            activateAuthSession(dispatch, data);
            showSuccess(data?.message || i18n.t('auth:toast.loginSuccess'));
            options?.onSuccess?.(data);
        },
        onError: (err) => {
            const msg = err.response?.data?.message || err.message || i18n.t('auth:toast.loginFailed');
            showError(msg);
            options?.onError?.(err);
        },
    });
}

export function useRegister(options = {}) {
    const dispatch = useDispatch();

    return useMutation({
        mutationFn: async (payload) => {
            const { data } = await api.post("/users/register", payload);
            return data;
        },
        onSuccess: (data) => {
            activateAuthSession(dispatch, data);
            showSuccess(data?.message || i18n.t('auth:toast.registerSuccess'));
            options?.onSuccess?.(data);
        },
        onError: (err) => {
            const msg = err.response?.data?.message || i18n.t('auth:toast.registerFailed');
            showError(msg);
            options?.onError?.(err);
        },
    });
}

export function useGoogleLogin(options = {}) {
    const dispatch = useDispatch();

    return useMutation({
        mutationFn: async (payload) => {
            const { data } = await api.post("/users/google-login", payload);
            if (data?.user?.type === 'admin' || data?.userType === 'admin') {
                throw new Error(i18n.t('auth:toast.invalidUser'));
            }
            return data;
        },
        onSuccess: (data) => {
            if (data?.needsType) {
                options?.onSuccess?.(data);
                return;
            }
            activateAuthSession(dispatch, data);
            showSuccess(
                data?.isNewUser
                    ? i18n.t('auth:toast.registerSuccess')
                    : i18n.t('auth:toast.loginSuccess')
            );
            options?.onSuccess?.(data);
        },
        onError: (err) => {
            const msg = err.response?.data?.message || i18n.t('auth:toast.loginFailed');
            showError(msg);
            options?.onError?.(err);
        },
    });
}

export function useUserProfile(enabled = true, options = {}) {
    const dispatch = useDispatch();
    const token = useSelector((s) => s.auth.token);

    const query = useQuery({
        queryKey: ["userProfile", token || null],
        queryFn: async () => {
            const { data } = await api.get("/users/user-profile", {
                headers: token ? { Authorization: `Bearer ${token}` } : undefined,
            });
            return data?.userDetails || data;
        },
        enabled: Boolean(enabled && token),
        retry: false,
        staleTime: 0,
        refetchOnMount: "always",
        ...options,
    });

    useEffect(() => {
        if (query.data && token && localStorage.getItem("token") === token) {
            dispatch(
                setCredentials({
                    token,
                    user: query.data,
                })
            );
        }
    }, [query.data, token, dispatch]);

    return query;
}

export function useForgotPassword(options = {}) {
    return useMutation({
        mutationFn: async (payload) => {
            const { data } = await api.post("/users/forgot-password", payload);
            return data;
        },
        onSuccess: (data) => {
            showSuccess(data?.message || i18n.t('auth:toast.forgotSuccess'));
            options?.onSuccess?.(data);
        },
        onError: (err) => {
            const msg = err.response?.data?.message || i18n.t('auth:toast.forgotFailed');
            showError(msg);
            options?.onError?.(err);
        },
    });
}

export function useResetPassword(options = {}) {
    return useMutation({
        mutationFn: async (payload) => {
            const { data } = await api.post("/users/reset-password", payload);
            return data;
        },
        onSuccess: (data) => {
            showSuccess(data?.message || i18n.t('auth:toast.resetSuccess'));
            options?.onSuccess?.(data);
        },
        onError: (err) => {
            const msg = err.response?.data?.message || i18n.t('auth:toast.resetFailed');
            showError(msg);
            options?.onError?.(err);
        },
    });
}

export function useChangePassword(options = {}) {
    const dispatch = useDispatch();
    const { token, user } = useSelector((s) => s.auth);

    return useMutation({
        mutationFn: async (payload) => {
            const { data } = await api.post("/users/change-password", payload);
            return data;
        },
        onSuccess: (data) => {
            if (token && user) {
                const updatedUser = { ...user, has_password: true };
                queryClient.setQueryData(["userProfile", token], updatedUser);
                dispatch(setCredentials({ token, user: updatedUser }));
            }
            queryClient.invalidateQueries({ queryKey: ["userProfile"] });
            showSuccess(data?.message || i18n.t('auth:toast.changeSuccess'));
            options?.onSuccess?.(data);
        },
        onError: (err) => {
            const msg = err.response?.data?.message || i18n.t('auth:toast.changeFailed');
            showError(msg);
            options?.onError?.(err);
        },
    });
}

