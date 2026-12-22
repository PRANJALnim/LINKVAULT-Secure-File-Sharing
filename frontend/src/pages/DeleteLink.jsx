import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Trash2, KeyRound } from 'lucide-react';
import { deleteContent } from '../utils/api';

// Lets whoever uploaded a link delete it early using the delete key they were given.
// The key is typed in, not put in the URL, so it doesn't end up in browser history or logs.
export default function DeleteLink() {
    const { id } = useParams();
    const navigate = useNavigate();
    const [key, setKey] = useState('');
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!key.trim()) {
            toast.error('Paste your delete key');
            return;
        }
        setLoading(true);
        try {
            await deleteContent(id, key.trim());
            toast.success('Link deleted');
            navigate('/');
        } catch (err) {
            toast.error(err.response?.data?.error || 'Failed to delete link');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen flex items-center justify-center p-6">
            <div className="w-full max-w-md">
                <div className="card-main rounded-3xl shadow-2xl p-8">
                    <div className="text-center mb-8">
                        <Trash2 className="w-12 h-12 mx-auto mb-4 text-red-400" />
                        <h1 className="text-2xl font-bold text-white mb-2">Delete link</h1>
                        <p className="text-gray-400 text-sm">
                            Link <span className="font-mono">{id}</span>. Paste the delete key you got when you created it.
                        </p>
                    </div>
                    <form onSubmit={handleSubmit} className="space-y-6">
                        <div className="relative">
                            <KeyRound className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
                            <input
                                type="password"
                                value={key}
                                onChange={(e) => setKey(e.target.value)}
                                placeholder="Delete key"
                                autoComplete="off"
                                className="w-full pl-12 pr-4 py-3 input-field rounded-xl text-sm font-mono"
                            />
                        </div>
                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full py-3 bg-red-600 hover:bg-red-500 text-white rounded-xl font-semibold transition-all disabled:opacity-50"
                        >
                            {loading ? 'Deleting...' : 'Delete permanently'}
                        </button>
                    </form>
                </div>
            </div>
        </div>
    );
}
