import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Upload, FileText, Lock, User, ChevronRight, CheckCircle2, Clock, Eye, Trash2 } from 'lucide-react';
import { uploadContent } from '../utils/api';
import { useAuth } from '../contexts/AuthContext';

export default function Home() {
    const navigate = useNavigate();
    const { user, isAuthenticated } = useAuth();
    const [uploadType, setUploadType] = useState('text');
    const [content, setContent] = useState('');
    const [file, setFile] = useState(null);
    const [password, setPassword] = useState('');
    const [expiryPreset, setExpiryPreset] = useState('10min');
    const [customExpiry, setCustomExpiry] = useState('');
    const [maxViews, setMaxViews] = useState('');
    const [showCustomViews, setShowCustomViews] = useState(false);
    const [linkName, setLinkName] = useState('');
    const [isOneTime, setIsOneTime] = useState(false);
    const [previousMaxViews, setPreviousMaxViews] = useState('');
    const [loading, setLoading] = useState(false);
    const [dragActive, setDragActive] = useState(false);
    const [step, setStep] = useState(1);

    // Auto-set max views to 1 when self-destruct is enabled, restore previous value when disabled
    useEffect(() => {
        if (isOneTime) {
            // Save current max views before setting to 1
            setPreviousMaxViews(maxViews);
            setMaxViews('1');
            setShowCustomViews(false);
        } else {
            // Restore previous max views when self-destruct is disabled
            if (previousMaxViews !== undefined) {
                setMaxViews(previousMaxViews);
            }
        }
    }, [isOneTime]);

    const handleDrag = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.type === 'dragenter' || e.type === 'dragover') {
            setDragActive(true);
        } else if (e.type === 'dragleave') {
            setDragActive(false);
        }
    };

    const handleDrop = (e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragActive(false);

        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
            setFile(e.dataTransfer.files[0]);
            setUploadType('file');
        }
    };

    const handleFileChange = (e) => {
        if (e.target.files && e.target.files[0]) {
            setFile(e.target.files[0]);
        }
    };

    const calculateExpiryDate = () => {
        if (expiryPreset === 'custom' && customExpiry) {
            return new Date(customExpiry).toISOString();
        }

        const now = new Date();
        const presets = {
            '10min': 10 * 60 * 1000,
            '1hour': 60 * 60 * 1000,
            '1day': 24 * 60 * 60 * 1000,
            '1week': 7 * 24 * 60 * 60 * 1000,
        };

        return new Date(now.getTime() + (presets[expiryPreset] || presets['10min'])).toISOString();
    };

    const resetForm = () => {
        setUploadType('text');
        setContent('');
        setFile(null);
        setPassword('');
        setExpiryPreset('10min');
        setCustomExpiry('');
        setMaxViews('');
        setShowCustomViews(false);
        setLinkName('');
        setIsOneTime(false);
        setPreviousMaxViews('');
        setStep(1);
    };

    const canProceedFromStep1 = () => {
        if (uploadType === 'text') return !!content.trim();
        return !!file;
    };

    const validateStep = (targetStep) => {
        if (targetStep <= 1) return true;

        if (!canProceedFromStep1()) {
            toast.error(uploadType === 'text' ? 'Please enter some text' : 'Please select a file');
            return false;
        }

        if (expiryPreset === 'custom' && !customExpiry) {
            toast.error('Please pick a custom expiry date/time');
            return false;
        }

        if (showCustomViews) {
            const views = parseInt(maxViews);
            if (Number.isNaN(views) || views < 1) {
                toast.error('Max views must be a positive number');
                return false;
            }
        }

        return true;
    };

    const goNext = () => {
        const next = Math.min(3, step + 1);
        if (!validateStep(next)) return;
        setStep(next);
    };

    const goBack = () => setStep((s) => Math.max(1, s - 1));

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (!validateStep(3)) return;

        setLoading(true);

        try {
            const data = {
                type: uploadType,
                content: uploadType === 'text' ? content : undefined,
                file: uploadType === 'file' ? file : undefined,
                password: password || undefined,
                expiresAt: calculateExpiryDate(),
                maxViews: maxViews ? parseInt(maxViews) : undefined,
                isOneTime,
                linkName: linkName || undefined,
            };

            const result = await uploadContent(data);
            toast.success('Content uploaded successfully!');
            navigate(`/success/${result.uniqueId}`, { state: { deleteToken: result.deleteToken } });
        } catch (error) {
            console.error('Upload error:', error);
            toast.error(error.response?.data?.error || 'Failed to upload content');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen p-6 md:p-12 lg:p-16 max-w-4xl mx-auto selection:bg-emerald-500/30">
            {/* Minimal Floating Header */}
            <header className="flex items-center justify-between mb-20 animate-enter" style={{ animationDelay: '0ms' }}>
                <button
                    type="button"
                    onClick={() => navigate('/')}
                    className="flex items-center gap-3 group"
                >
                    <div className="w-8 h-8 bg-white text-black flex items-center justify-center font-bold rounded-sm group-hover:bg-emerald-400 transition-colors">
                        L
                    </div>
                    <span className="font-mono font-bold text-lg tracking-tight group-hover:text-white transition-colors">LinkVault</span>
                </button>

                <nav className="flex items-center gap-6">
                    {isAuthenticated ? (
                        <>
                            <button onClick={() => navigate('/my-links')} className="nav-btn">My Links</button>
                            <button onClick={() => navigate('/profile')} className="nav-btn">Profile</button>
                            <button
                                onClick={() => {
                                    localStorage.removeItem('token');
                                    window.location.href = '/login';
                                }}
                                className="nav-btn text-red-400 hover:text-red-300"
                            >
                                Logout
                            </button>
                        </>
                    ) : (
                        <>
                            <button onClick={() => navigate('/login')} className="nav-btn">Login</button>
                            <button onClick={() => navigate('/register')} className="nav-btn active">Register</button>
                        </>
                    )}
                </nav>
            </header>

            <main className="animate-enter" style={{ animationDelay: '100ms' }}>
                {/* Title Section */}
                <div className="mb-16">
                    <h1 className="text-5xl md:text-6xl font-bold text-white mb-6 tracking-tighter">
                        Share securely.
                    </h1>
                    <p className="text-xl text-gray-500 max-w-lg leading-relaxed">
                        Upload content. Set expiry. Self-destruct. <br />
                        Encrypted and ephemeral by design.
                    </p>
                </div>

                {/* Progress Indicators (Minimal) */}
                <div className="flex items-center gap-4 mb-12 font-mono text-sm text-gray-600">
                    <div className={`transition-colors ${step >= 1 ? 'text-emerald-400' : ''}`}>01 CONTENT</div>
                    <div className="w-8 h-px bg-gray-800"></div>
                    <div className={`transition-colors ${step >= 2 ? 'text-emerald-400' : ''}`}>02 SETTINGS</div>
                    <div className="w-8 h-px bg-gray-800"></div>
                    <div className={`transition-colors ${step >= 3 ? 'text-emerald-400' : ''}`}>03 REVIEW</div>
                </div>

                {/* Main Form Area - No Card Wrapper */}
                <form onSubmit={handleSubmit} className="max-w-2xl">
                    {step === 1 && (
                        <div className="animate-enter space-y-12">
                            {/* Type Toggle */}
                            <div className="flex border-b border-gray-800 w-fit">
                                <button
                                    type="button"
                                    onClick={() => setUploadType('text')}
                                    className={`toggle-minimal ${uploadType === 'text' ? 'active' : ''}`}
                                >
                                    TEXT
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setUploadType('file')}
                                    className={`toggle-minimal ${uploadType === 'file' ? 'active' : ''}`}
                                >
                                    FILE
                                </button>
                            </div>

                            {/* Input Area */}
                            <div className="min-h-[200px]">
                                {uploadType === 'text' ? (
                                    <div className="group">
                                        <textarea
                                            value={content}
                                            onChange={(e) => setContent(e.target.value)}
                                            placeholder="Type or paste your secure content here..."
                                            className="w-full h-64 bg-transparent border-none text-xl md:text-2xl text-white placeholder-gray-700 resize-none focus:ring-0 p-0 leading-relaxed font-mono selection:bg-emerald-500/30 focus:outline-none"
                                            autoFocus
                                        />
                                        <div className="text-right text-xs text-gray-600 font-mono mt-4">
                                            {content.length} chars
                                        </div>
                                    </div>
                                ) : (
                                    <div
                                        onDragEnter={handleDrag}
                                        onDragLeave={handleDrag}
                                        onDragOver={handleDrag}
                                        onDrop={handleDrop}
                                        className={`border-2 border-dashed rounded-lg p-12 text-center transition-all ${dragActive ? 'border-emerald-500 bg-emerald-500/5' : 'border-gray-800 hover:border-gray-700'}`}
                                    >
                                        <input
                                            type="file"
                                            onChange={handleFileChange}
                                            className="hidden"
                                            id="file-upload"
                                        />
                                        <label htmlFor="file-upload" className="cursor-pointer block">
                                            <Upload className="w-12 h-12 mx-auto mb-6 text-gray-600" />
                                            <div className="text-xl font-medium text-white mb-2">{file ? file.name : 'Drop file here'}</div>
                                            <div className="text-gray-500 font-mono text-sm">or click to browse</div>
                                        </label>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {step === 2 && (
                        <div className="animate-enter space-y-12">
                            {/* Expiry Section */}
                            <div>
                                <label className="form-group-label">Expiration</label>
                                <div className="flex flex-wrap gap-3 mt-4">
                                    {[
                                        { value: '10min', label: '10 MINS' },
                                        { value: '1hour', label: '1 HOUR' },
                                        { value: '1day', label: '1 DAY' },
                                        { value: '1week', label: '1 WEEK' },
                                        { value: 'custom', label: 'CUSTOM' },
                                    ].map((preset) => (
                                        <button
                                            key={preset.value}
                                            type="button"
                                            onClick={() => setExpiryPreset(preset.value)}
                                            className={`pill-minimal px-4 py-2 text-xs font-bold tracking-wider rounded-sm ${expiryPreset === preset.value ? 'active' : ''}`}
                                        >
                                            {preset.label}
                                        </button>
                                    ))}
                                </div>
                                {expiryPreset === 'custom' && (
                                    <input
                                        type="datetime-local"
                                        value={customExpiry}
                                        onChange={(e) => setCustomExpiry(e.target.value)}
                                        className="mt-6 w-full input-minimal text-lg"
                                        required
                                    />
                                )}
                            </div>

                            {/* Optional Security */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                                <div>
                                    <label className="form-group-label">Password Protection</label>
                                    <input
                                        type="password"
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        placeholder="Optional password..."
                                        className="w-full input-minimal"
                                    />
                                </div>
                                <div>
                                    <label className="form-group-label">Custom Link Name</label>
                                    <input
                                        type="text"
                                        value={linkName}
                                        onChange={(e) => setLinkName(e.target.value)}
                                        placeholder="Optional-link-name"
                                        className="w-full input-minimal"
                                    />
                                </div>
                            </div>

                            {/* Views Limit */}
                            <div>
                                <label className="form-group-label">Access Limits</label>
                                <div className="mt-4 flex items-center justify-between border-b border-gray-800 pb-4">
                                    <div>
                                        <div className="text-white font-medium">Self-Destruct</div>
                                        <div className="text-gray-500 text-sm">Delete after single view</div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setIsOneTime(!isOneTime)}
                                        className={`w-12 h-6 rounded-full relative transition-colors ${isOneTime ? 'bg-emerald-500' : 'bg-gray-800'}`}
                                    >
                                        <div className={`absolute top-1 left-1 w-4 h-4 bg-black rounded-full transition-transform ${isOneTime ? 'translate-x-6' : ''}`} />
                                    </button>
                                </div>

                                {!isOneTime && (
                                    <div className="mt-8">
                                        <span className="text-gray-500 text-sm mr-4">Max Views:</span>
                                        <select
                                            value={showCustomViews ? 'custom' : (maxViews || 'unlimited')}
                                            onChange={(e) => {
                                                const value = e.target.value;
                                                if (value === 'unlimited') {
                                                    setMaxViews('');
                                                    setShowCustomViews(false);
                                                } else if (value === 'custom') {
                                                    setShowCustomViews(true);
                                                } else {
                                                    setMaxViews(value);
                                                    setShowCustomViews(false);
                                                }
                                            }}
                                            className="bg-transparent text-white border-b border-gray-700 focus:border-emerald-500 outline-none pb-1 font-mono"
                                        >
                                            <option value="unlimited">Unlimited</option>
                                            <option value="5">5 Views</option>
                                            <option value="10">10 Views</option>
                                            <option value="custom">Custom</option>
                                        </select>
                                        {showCustomViews && (
                                            <input
                                                type="number"
                                                value={maxViews}
                                                onChange={(e) => setMaxViews(e.target.value)}
                                                placeholder="Count"
                                                className="ml-4 bg-transparent border-b border-gray-700 text-white w-20 text-center pb-1 focus:border-emerald-500 outline-none"
                                            />
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {step === 3 && (
                        <div className="animate-enter">
                            <h2 className="text-2xl font-bold text-white mb-8">Confirm Details</h2>
                            
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-12 font-mono text-sm">
                                <div className="space-y-6">
                                    <div>
                                        <div className="text-gray-500 uppercase text-xs mb-1">Content Type</div>
                                        <div className="text-emerald-400">{uploadType.toUpperCase()}</div>
                                    </div>
                                    <div>
                                        <div className="text-gray-500 uppercase text-xs mb-1">Content Preview</div>
                                        <div className="text-white truncate">
                                            {uploadType === 'text' ? (content || 'Empty') : (file?.name || 'No File')}
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-6">
                                    <div>
                                        <div className="text-gray-500 uppercase text-xs mb-1">Expiry</div>
                                        <div className="text-white">{expiryPreset === 'custom' ? 'Custom Date' : expiryPreset.toUpperCase()}</div>
                                    </div>
                                    <div className="flex gap-12">
                                        <div>
                                            <div className="text-gray-500 uppercase text-xs mb-1">Password</div>
                                            <div className="text-white">{password ? 'YES' : 'NO'}</div>
                                        </div>
                                        <div>
                                            <div className="text-gray-500 uppercase text-xs mb-1">One-Time</div>
                                            <div className="text-white">{isOneTime ? 'YES' : 'NO'}</div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="mt-16 pt-8 border-t border-gray-800">
                                <p className="text-gray-500 text-sm mb-6">
                                    By clicking generate, your content will be encrypted and stored securely until it expires.
                                </p>
                            </div>
                        </div>
                    )}

                    {/* Navigation Actions */}
                    <div className="mt-16 flex items-center justify-between">
                        {step > 1 ? (
                            <button
                                type="button"
                                onClick={goBack}
                                className="nav-btn pl-0 hover:pl-2 transition-all"
                            >
                                ← BACK
                            </button>
                        ) : (
                             <button
                                type="button"
                                onClick={resetForm}
                                className="nav-btn pl-0 text-gray-700 hover:text-red-500"
                            >
                                CLEAR
                            </button>
                        )}

                        {step < 3 ? (
                            <button
                                type="button"
                                onClick={goNext}
                                disabled={step === 1 && !canProceedFromStep1()}
                                className="btn-primary px-8 py-4 rounded-sm text-lg"
                            >
                                CONTINUE →
                            </button>
                        ) : (
                            <button
                                type="submit"
                                disabled={loading}
                                className="btn-primary px-8 py-4 rounded-sm text-lg w-full md:w-auto"
                            >
                                {loading ? 'GENERATING...' : 'GENERATE LINK'}
                            </button>
                        )}
                    </div>
                </form>
            </main>
        </div>
    );
}
