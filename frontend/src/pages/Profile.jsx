import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { User, Mail, Lock, ArrowLeft, Save, ShieldCheck, KeyRound } from 'lucide-react';
import api from '../utils/api';

export default function Profile() {
    const navigate = useNavigate();
    const [profile, setProfile] = useState(null);
    const [email, setEmail] = useState('');
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        loadProfile();
    }, []);

    const loadProfile = async () => {
        try {
            const response = await api.get('/profile');
            setProfile(response.data);
            setEmail(response.data.email);
        } catch (error) {
            toast.error('Failed to load profile');
            navigate('/login');
        }
    };

    const handleUpdateEmail = async (e) => {
        e.preventDefault();
        setLoading(true);

        try {
            await api.put('/profile/email', { email });
            toast.success('Email updated successfully');
            loadProfile();
        } catch (error) {
            toast.error(error.response?.data?.error || 'Failed to update email');
        } finally {
            setLoading(false);
        }
    };

    const handleChangePassword = async (e) => {
        e.preventDefault();

        if (newPassword !== confirmPassword) {
            toast.error('Passwords do not match');
            return;
        }

        setLoading(true);

        try {
            await api.put('/profile/password', { currentPassword, newPassword });
            toast.success('Password changed successfully');
            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
        } catch (error) {
            toast.error(error.response?.data?.error || 'Failed to change password');
        } finally {
            setLoading(false);
        }
    };

    if (!profile) {
        return (
            <div className="min-h-screen flex items-center justify-center">
                <div className="w-8 h-8 border-4 border-primary-500 border-t-transparent rounded-full animate-spin"></div>
            </div>
        );
    }

    return (
        <div className="min-h-screen p-6">
            <div className="max-w-5xl mx-auto">
                <div className="flex items-center justify-between gap-4 mb-6">
                    <button
                        type="button"
                        onClick={() => navigate('/my-links')}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl glass-hover text-gray-200 text-sm font-semibold"
                    >
                        <ArrowLeft className="w-4 h-4" />
                        Back
                    </button>
                    <div className="text-right">
                        <div className="text-2xl font-bold text-white">Account</div>
                        <div className="text-sm text-gray-400">Update your email and password</div>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <div className="lg:col-span-1">
                        <div className="glass rounded-2xl p-6">
                            <div className="flex items-center gap-4">
                                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-primary-600 to-accent-600 flex items-center justify-center shadow-lg shadow-primary-600/20">
                                    <User className="w-7 h-7 text-white" />
                                </div>
                                <div className="min-w-0">
                                    <div className="text-white font-semibold truncate">{profile.email}</div>
                                    <div className="text-gray-400 text-xs">
                                        Member since {new Date(profile.created_at).toLocaleDateString()}
                                    </div>
                                </div>
                            </div>

                            <div className="mt-6 space-y-3">
                                <div className="flex items-center gap-3 rounded-xl bg-slate-900/30 border border-white/10 p-4">
                                    <ShieldCheck className="w-5 h-5 text-emerald-400" />
                                    <div>
                                        <div className="text-white text-sm font-semibold">Security</div>
                                        <div className="text-gray-400 text-xs">Keep your link dashboard private</div>
                                    </div>
                                </div>
                                <div className="flex items-center gap-3 rounded-xl bg-slate-900/30 border border-white/10 p-4">
                                    <KeyRound className="w-5 h-5 text-primary-300" />
                                    <div>
                                        <div className="text-white text-sm font-semibold">Password</div>
                                        <div className="text-gray-400 text-xs">Use a strong, unique password</div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="lg:col-span-2 space-y-6">
                        <div className="glass rounded-2xl p-6">
                            <div className="flex items-center justify-between gap-4">
                                <div>
                                    <div className="text-white font-semibold">Email</div>
                                    <div className="text-gray-400 text-sm">Change the email associated with your account.</div>
                                </div>
                            </div>

                            <form onSubmit={handleUpdateEmail} className="mt-5 space-y-4">
                                <div className="relative">
                                    <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
                                    <input
                                        type="email"
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        className="w-full pl-12 pr-4 py-3 rounded-2xl bg-slate-900/30 border border-white/10 text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-primary-500"
                                        required
                                    />
                                </div>
                                <button
                                    type="submit"
                                    disabled={loading || email === profile.email}
                                    className="w-full py-3 rounded-2xl bg-gradient-to-r from-primary-600 to-accent-600 hover:from-primary-500 hover:to-accent-500 text-white font-semibold transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                                >
                                    <Save className="w-5 h-5" />
                                    Save Email
                                </button>
                            </form>
                        </div>

                        <div className="glass rounded-2xl p-6">
                            <div>
                                <div className="text-white font-semibold">Password</div>
                                <div className="text-gray-400 text-sm">Update your password to keep your account secure.</div>
                            </div>

                            <form onSubmit={handleChangePassword} className="mt-5 space-y-4">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="relative md:col-span-2">
                                        <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
                                        <input
                                            type="password"
                                            value={currentPassword}
                                            onChange={(e) => setCurrentPassword(e.target.value)}
                                            placeholder="Current password"
                                            className="w-full pl-12 pr-4 py-3 rounded-2xl bg-slate-900/30 border border-white/10 text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-primary-500"
                                            required
                                        />
                                    </div>
                                    <div className="relative">
                                        <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
                                        <input
                                            type="password"
                                            value={newPassword}
                                            onChange={(e) => setNewPassword(e.target.value)}
                                            placeholder="New password"
                                            className="w-full pl-12 pr-4 py-3 rounded-2xl bg-slate-900/30 border border-white/10 text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-primary-500"
                                            required
                                            minLength={8}
                                        />
                                    </div>
                                    <div className="relative">
                                        <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
                                        <input
                                            type="password"
                                            value={confirmPassword}
                                            onChange={(e) => setConfirmPassword(e.target.value)}
                                            placeholder="Confirm password"
                                            className="w-full pl-12 pr-4 py-3 rounded-2xl bg-slate-900/30 border border-white/10 text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-primary-500"
                                            required
                                        />
                                    </div>
                                </div>

                                {newPassword && confirmPassword && (
                                    <div className={`text-sm ${newPassword === confirmPassword ? 'text-emerald-300' : 'text-red-300'}`}>
                                        {newPassword === confirmPassword ? 'Passwords match' : 'Passwords do not match'}
                                    </div>
                                )}

                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="w-full py-3 rounded-2xl bg-emerald-600/90 hover:bg-emerald-600 text-white font-semibold transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                                >
                                    <Lock className="w-5 h-5" />
                                    Change Password
                                </button>
                            </form>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
