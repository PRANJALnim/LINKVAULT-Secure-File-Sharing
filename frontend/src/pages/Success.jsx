import React, { useState } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import toast from 'react-hot-toast';
import { Copy, Check, Home, ExternalLink, KeyRound } from 'lucide-react';
import { copyToClipboard } from '../utils/helpers';

export default function Success() {
    const { id } = useParams();
    const navigate = useNavigate();
    const [copied, setCopied] = useState(false);
    // Only available right after upload (passed from the upload page, never stored).
    const deleteToken = useLocation().state?.deleteToken;

    const shareUrl = `${window.location.origin}/view/${id}`;
    const deleteUrl = `${window.location.origin}/delete/${id}`;

    const handleCopyKey = async () => {
        try {
            await copyToClipboard(deleteToken);
            toast.success('Delete key copied');
        } catch {
            toast.error('Failed to copy');
        }
    };

    const handleCopy = async () => {
        try {
            await copyToClipboard(shareUrl);
            setCopied(true);
            toast.success('Link copied to clipboard!');
            setTimeout(() => setCopied(false), 2000);
        } catch (err) {
            toast.error('Failed to copy link');
        }
    };

    const handleVisit = () => {
        window.open(shareUrl, '_blank');
    };

    return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#050505] selection:bg-emerald-500/30">
            <div className="w-full max-w-2xl animate-enter">
                {/* Success Header - Minimal */}
                <div className="text-center mb-16">
                    <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-emerald-500/10 mb-8 ring-1 ring-emerald-500/50">
                        <Check className="w-10 h-10 text-emerald-500" />
                    </div>
                    <h1 className="text-4xl md:text-5xl font-bold text-white mb-4 tracking-tight">
                        Link Ready.
                    </h1>
                    <p className="text-gray-500 text-lg">
                        Your secure link has been generated.
                    </p>
                </div>

                {/* Main Content - No Card */}
                <div className="space-y-12">
                    {/* Share Link */}
                    <div>
                        <label className="form-group-label">Shareable Link</label>
                        <div className="flex gap-4 mt-2">
                            <input
                                type="text"
                                value={shareUrl}
                                readOnly
                                className="flex-1 input-minimal text-xl font-mono text-emerald-400 border-emerald-500/50 focus:border-emerald-400 truncate"
                            />
                            <button
                                onClick={handleCopy}
                                className="btn-primary px-6 py-3 rounded-sm flex items-center gap-2"
                            >
                                {copied ? <Check className="w-5 h-5" /> : <Copy className="w-5 h-5" />}
                                <span className="hidden sm:inline">{copied ? 'COPIED' : 'COPY'}</span>
                            </button>
                        </div>
                    </div>

                    {/* Delete key: lets the uploader remove the link early, even without an account */}
                    {deleteToken && (
                        <div>
                            <label className="form-group-label flex items-center gap-2">
                                <KeyRound className="w-4 h-4" /> Delete key (keep it private)
                            </label>
                            <div className="flex gap-4 mt-2">
                                <input
                                    type="text"
                                    value={deleteToken}
                                    readOnly
                                    className="flex-1 input-minimal text-sm font-mono text-gray-300 truncate"
                                />
                                <button onClick={handleCopyKey} className="btn-secondary px-6 py-3 rounded-sm flex items-center gap-2">
                                    <Copy className="w-5 h-5" />
                                    <span className="hidden sm:inline">COPY</span>
                                </button>
                            </div>
                            <p className="text-gray-600 text-xs mt-2">
                                To delete this link before it expires, open {deleteUrl} and paste this key.
                            </p>
                        </div>
                    )}

                    {/* QR Code */}
                    <div className="text-center py-8 border-y border-gray-800">
                        <p className="text-xs font-mono text-gray-600 mb-6 uppercase tracking-widest">Mobile Share</p>
                        <div className="inline-block p-4 bg-white rounded-sm">
                            <QRCodeSVG value={shareUrl} size={180} />
                        </div>
                    </div>

                    {/* Actions */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                        <button
                            onClick={handleVisit}
                            className="btn-secondary px-6 py-4 rounded-sm flex items-center justify-center gap-2"
                        >
                            <ExternalLink className="w-4 h-4" />
                            OPEN LINK
                        </button>
                        <button
                            onClick={() => navigate('/')}
                            className="btn-primary px-6 py-4 rounded-sm flex items-center justify-center gap-2"
                        >
                            <Home className="w-4 h-4" />
                            CREATE NEW
                        </button>
                    </div>

                    {/* Warning/Info */}
                    <div className="text-center space-y-2">
                        <p className="text-amber-500/80 text-sm font-mono">
                            ⚠ WARNING: Save this link now.
                        </p>
                        <p className="text-gray-600 text-xs">
                            It cannot be retrieved once you leave this page.
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
}
