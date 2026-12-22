import axios from 'axios';

// Same-origin by default: in development Vite proxies /api to the backend,
// and in Docker Nginx serves the app and proxies /api. Same origin means the
// session cookie works with sameSite=strict and no CORS setup is needed.
const API_URL = import.meta.env.VITE_API_URL || '/api';

const api = axios.create({
    baseURL: API_URL,
    withCredentials: true,
    headers: { 'Content-Type': 'application/json' },
});

// ---------- Auth ----------
export const register = async (email, password) => (await api.post('/auth/register', { email, password })).data;
export const login = async (email, password) => (await api.post('/auth/login', { email, password })).data;
export const logout = async () => (await api.post('/auth/logout')).data;
export const getCurrentUser = async () => (await api.get('/auth/me')).data;
export const forgotPassword = async (email) => (await api.post('/auth/forgot-password', { email })).data;
export const resetPassword = async (token, newPassword) =>
    (await api.post('/auth/reset-password', { token, newPassword })).data;

// ---------- Links ----------
// The API returns links one page at a time. This page filters and sorts on the
// client, so it fetches every page (100 at a time).
export const getMyLinks = async () => {
    const links = [];
    let cursor = null;
    do {
        const { data } = await api.get('/my-links', { params: { limit: 100, ...(cursor && { cursor }) } });
        links.push(...data.links);
        cursor = data.nextCursor;
    } while (cursor);
    return { links };
};

export const uploadContent = async (formData) => {
    const payload = new FormData();
    if (formData?.type) payload.append('type', formData.type);
    if (formData?.content !== undefined && formData?.content !== null) payload.append('content', formData.content);
    if (formData?.password) payload.append('password', formData.password);
    if (formData?.expiresAt) payload.append('expiresAt', formData.expiresAt);
    if (formData?.maxViews !== undefined && formData?.maxViews !== null && formData?.maxViews !== '') {
        payload.append('maxViews', String(formData.maxViews));
    }
    if (formData?.isOneTime !== undefined && formData?.isOneTime !== null) {
        payload.append('isOneTime', String(formData.isOneTime));
    }
    if (formData?.linkName) payload.append('linkName', formData.linkName);
    // The file goes last: the server streams it to storage as it arrives, and
    // having the other fields first lets it validate them before the upload starts.
    if (formData?.file) payload.append('file', formData.file);

    const response = await api.post('/upload', payload, { headers: { 'Content-Type': 'multipart/form-data' } });
    return response.data;
};

// Opening a link uses up a view, so it is a POST, and the password goes in the
// body (never in the URL, where it would be logged).
export const openContent = async (id, password = null) =>
    (await api.post(`/content/${id}/open`, password ? { password } : {})).data;

// Signed-in owners are recognised by their session; anyone else needs the delete key.
export const deleteContent = async (id, deleteToken = null) =>
    (await api.delete(`/delete/${id}`, { headers: deleteToken ? { 'X-Delete-Token': deleteToken } : {} })).data;

export default api;
