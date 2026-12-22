import { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { getMyLinks, deleteContent } from '../utils/api';
import { Link as LinkIcon, FileText, File, Copy, Trash2, Home, Clock, Eye, Search, Filter, ArrowUpDown, CheckCircle2, XCircle } from 'lucide-react';
import { copyToClipboard } from '../utils/clipboard';
import toast from 'react-hot-toast';

export default function MyLinks() {
    const [links, setLinks] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [typeFilter, setTypeFilter] = useState('all');
    const [statusFilter, setStatusFilter] = useState('all');
    const [sortBy, setSortBy] = useState('newest');
    const { user } = useAuth();
    const navigate = useNavigate();

    const stats = useMemo(() => {
        const now = new Date();
        const total = links.length;
        const active = links.filter((l) => !l.expiresAt || new Date(l.expiresAt) > now).length;
        const expired = total - active;
        const totalViews = links.reduce((sum, l) => sum + (l.viewCount || 0), 0);
        return { total, active, expired, totalViews };
    }, [links]);

    useEffect(() => {
        fetchLinks();
    }, []);

    const fetchLinks = async () => {
        try {
            const data = await getMyLinks();
            setLinks(data.links);
        } catch (error) {
            toast.error('Failed to load links');
        } finally {
            setLoading(false);
        }
    };

    const handleCopyLink = (uniqueId) => {
        const url = `${window.location.origin}/view/${uniqueId}`;
        copyToClipboard(url);
        toast.success('Link copied to clipboard!');
    };

    const handleDelete = async (uniqueId) => {
        if (!confirm('Are you sure you want to delete this link?')) return;

        try {
            await deleteContent(uniqueId);
            toast.success('Link deleted successfully');
            setLinks(links.filter(link => link.uniqueId !== uniqueId));
        } catch (error) {
            toast.error(error.response?.data?.error || 'Failed to delete link');
        }
    };

    const formatDate = (dateString) => {
        return new Date(dateString).toLocaleString();
    };

    const formatFileSize = (bytes) => {
        if (!bytes) return 'N/A';
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(1024));
        return `${(bytes / Math.pow(1024, i)).toFixed(2)} ${sizes[i]}`;
    };

    // Filter and sort links
    const filteredLinks = useMemo(() => {
        let filtered = [...links];

        // Search filter
        if (searchQuery) {
            filtered = filtered.filter(link =>
                (link.link_name?.toLowerCase().includes(searchQuery.toLowerCase())) ||
                (link.type === 'text' && link.contentPreview?.toLowerCase().includes(searchQuery.toLowerCase())) ||
                (link.fileName?.toLowerCase().includes(searchQuery.toLowerCase()))
            );
        }

        // Type filter
        if (typeFilter !== 'all') {
            filtered = filtered.filter(link => link.type === typeFilter);
        }

        // Status filter
        if (statusFilter !== 'all') {
            const now = new Date();
            if (statusFilter === 'active') {
                filtered = filtered.filter(link => !link.expires_at || new Date(link.expires_at) > now);
            } else if (statusFilter === 'expired') {
                filtered = filtered.filter(link => link.expires_at && new Date(link.expires_at) <= now);
            }
        }

        // Sort
        filtered.sort((a, b) => {
            switch (sortBy) {
                case 'newest':
                    return new Date(b.created_at) - new Date(a.created_at);
                case 'oldest':
                    return new Date(a.created_at) - new Date(b.created_at);
                case 'most_viewed':
                    return (b.view_count || 0) - (a.view_count || 0);
                default:
                    return 0;
            }
        });

        return filtered;
    }, [links, searchQuery, typeFilter, statusFilter, sortBy]);

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center">
                <div className="text-center">
                    <div className="w-16 h-16 border-4 border-primary-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                    <p className="text-gray-400">Loading your links...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen p-4 md:p-8">
            <div className="max-w-6xl mx-auto">
                <div className="mb-6">
                    <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
                        <div>
                            <div className="flex items-center gap-3">
                                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-primary-600 to-accent-600 flex items-center justify-center shadow-lg shadow-primary-600/20">
                                    <LinkIcon className="w-6 h-6 text-white" />
                                </div>
                                <div>
                                    <h1 className="text-3xl font-bold text-white">Link Dashboard</h1>
                                    <p className="text-gray-400 text-sm">Signed in as <span className="text-primary-300">{user?.email}</span></p>
                                </div>
                            </div>
                        </div>

                        <div className="flex gap-2">
                            <Link
                                to="/"
                                className="px-4 py-2 rounded-xl glass-hover text-gray-200 text-sm font-semibold"
                            >
                                <Home className="w-4 h-4 inline mr-2" />
                                Create
                            </Link>
                            <button
                                type="button"
                                onClick={() => navigate('/profile')}
                                className="px-4 py-2 rounded-xl glass-hover text-gray-200 text-sm font-semibold"
                            >
                                Profile
                            </button>
                        </div>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
                    <div className="glass rounded-2xl p-5">
                        <div className="text-gray-400 text-xs">Total links</div>
                        <div className="mt-1 text-2xl font-bold text-white">{stats.total}</div>
                    </div>
                    <div className="glass rounded-2xl p-5">
                        <div className="text-gray-400 text-xs">Active</div>
                        <div className="mt-1 flex items-center gap-2">
                            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                            <div className="text-2xl font-bold text-white">{stats.active}</div>
                        </div>
                    </div>
                    <div className="glass rounded-2xl p-5">
                        <div className="text-gray-400 text-xs">Expired</div>
                        <div className="mt-1 flex items-center gap-2">
                            <XCircle className="w-5 h-5 text-red-400" />
                            <div className="text-2xl font-bold text-white">{stats.expired}</div>
                        </div>
                    </div>
                    <div className="glass rounded-2xl p-5">
                        <div className="text-gray-400 text-xs">Total views</div>
                        <div className="mt-1 text-2xl font-bold text-white">{stats.totalViews}</div>
                    </div>
                </div>

                <div className="glass rounded-2xl p-5 mb-6">
                    <div className="flex flex-col lg:flex-row gap-4 lg:items-center">
                        <div className="flex-1 relative">
                            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Search by name, text, or filename"
                                className="w-full pl-12 pr-4 py-3 rounded-2xl bg-slate-900/30 border border-white/10 text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-primary-500"
                            />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 lg:w-[520px]">
                            <div className="relative">
                                <Filter className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500 pointer-events-none" />
                                <select
                                    value={typeFilter}
                                    onChange={(e) => setTypeFilter(e.target.value)}
                                    className="w-full pl-12 pr-4 py-3 rounded-2xl bg-slate-900/30 border border-white/10 text-white focus:outline-none focus:ring-2 focus:ring-primary-500 appearance-none"
                                >
                                    <option value="all">All types</option>
                                    <option value="text">Text</option>
                                    <option value="file">File</option>
                                </select>
                            </div>

                            <div className="relative">
                                <Clock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500 pointer-events-none" />
                                <select
                                    value={statusFilter}
                                    onChange={(e) => setStatusFilter(e.target.value)}
                                    className="w-full pl-12 pr-4 py-3 rounded-2xl bg-slate-900/30 border border-white/10 text-white focus:outline-none focus:ring-2 focus:ring-primary-500 appearance-none"
                                >
                                    <option value="all">All status</option>
                                    <option value="active">Active</option>
                                    <option value="expired">Expired</option>
                                </select>
                            </div>

                            <div className="relative">
                                <ArrowUpDown className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500 pointer-events-none" />
                                <select
                                    value={sortBy}
                                    onChange={(e) => setSortBy(e.target.value)}
                                    className="w-full pl-12 pr-4 py-3 rounded-2xl bg-slate-900/30 border border-white/10 text-white focus:outline-none focus:ring-2 focus:ring-primary-500 appearance-none"
                                >
                                    <option value="newest">Newest</option>
                                    <option value="oldest">Oldest</option>
                                    <option value="most_viewed">Most viewed</option>
                                </select>
                            </div>
                        </div>
                    </div>

                    <div className="mt-4 text-sm text-gray-400">
                        Showing <span className="text-gray-200 font-semibold">{filteredLinks.length}</span> of <span className="text-gray-200 font-semibold">{links.length}</span>
                    </div>
                </div>

                {filteredLinks.length === 0 ? (
                    <div className="glass rounded-2xl p-12 text-center">
                        <LinkIcon className="w-16 h-16 mx-auto mb-4 text-gray-600" />
                        <h2 className="text-xl font-semibold text-white mb-2">
                            {links.length === 0 ? 'No links created yet' : 'No results'}
                        </h2>
                        <p className="text-gray-400 mb-6">
                            {links.length === 0 ? 'Create your first link from the upload wizard.' : 'Try changing filters or your search query.'}
                        </p>
                        <Link
                            to="/"
                            className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-primary-600 to-accent-600 hover:from-primary-500 hover:to-accent-500 text-white font-semibold rounded-xl shadow-lg transition-all"
                        >
                            Create Link
                        </Link>
                    </div>
                ) : (
                    <div className="overflow-hidden rounded-2xl border border-white/10 bg-slate-900/20">
                        <div className="grid grid-cols-12 gap-2 px-5 py-3 text-xs font-semibold text-gray-400 border-b border-white/10">
                            <div className="col-span-6">Name</div>
                            <div className="col-span-2">Status</div>
                            <div className="col-span-2">Views</div>
                            <div className="col-span-2 text-right">Actions</div>
                        </div>

                        <div className="divide-y divide-white/10">
                            {filteredLinks.map((link) => {
                                const now = new Date();
                                const expired = link.expiresAt && new Date(link.expiresAt) <= now;

                                return (
                                    <div key={link.uniqueId} className="grid grid-cols-12 gap-2 px-5 py-4 items-center">
                                        <div className="col-span-12 md:col-span-6 min-w-0">
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div className={`w-10 h-10 rounded-xl flex items-center justify-center border ${link.type === 'text' ? 'border-primary-500/30 bg-primary-500/10' : 'border-accent-500/30 bg-accent-500/10'}`}>
                                                    {link.type === 'text' ? (
                                                        <FileText className="w-5 h-5 text-primary-300" />
                                                    ) : (
                                                        <File className="w-5 h-5 text-accent-300" />
                                                    )}
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="text-white font-semibold truncate">
                                                        {link.link_name || (link.type === 'text' ? 'Text Content' : link.fileName)}
                                                    </div>
                                                    <div className="text-xs text-gray-400 truncate">
                                                        ID: {link.uniqueId} · Created: {formatDate(link.createdAt)}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="col-span-6 md:col-span-2">
                                            <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border ${expired ? 'border-red-500/30 bg-red-500/10 text-red-200' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'}`}>
                                                {expired ? <XCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                                                {expired ? 'Expired' : 'Active'}
                                            </div>
                                            <div className="text-xs text-gray-400 mt-2">
                                                Expires: {formatDate(link.expiresAt)}
                                            </div>
                                        </div>

                                        <div className="col-span-6 md:col-span-2">
                                            <div className="flex items-center gap-2 text-gray-200 font-semibold">
                                                <Eye className="w-4 h-4 text-gray-400" />
                                                {link.viewCount}
                                            </div>
                                            {link.type === 'file' && (
                                                <div className="text-xs text-gray-400 mt-2">{formatFileSize(link.fileSize)}</div>
                                            )}
                                        </div>

                                        <div className="col-span-12 md:col-span-2 flex md:justify-end gap-2">
                                            <Link
                                                to={`/view/${link.uniqueId}`}
                                                className="px-3 py-2 rounded-xl glass-hover text-gray-200 text-sm font-semibold"
                                            >
                                                Open
                                            </Link>
                                            <button
                                                onClick={() => handleCopyLink(link.uniqueId)}
                                                className="p-2 rounded-xl glass-hover text-gray-200"
                                                title="Copy link"
                                            >
                                                <Copy className="w-5 h-5" />
                                            </button>
                                            <button
                                                onClick={() => handleDelete(link.uniqueId)}
                                                className="p-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 transition-colors text-red-200"
                                                title="Delete"
                                            >
                                                <Trash2 className="w-5 h-5" />
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
