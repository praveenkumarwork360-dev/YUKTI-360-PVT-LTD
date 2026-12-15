import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[var(--cream-2)] flex items-center justify-center">
      <div className="text-center">
        <h1 className="text-6xl font-bold text-[var(--sand)] mb-4">404</h1>
        <h2 className="text-xl font-medium text-[var(--ink-2)] mb-2">Page Not Found</h2>
        <p className="text-sm text-[var(--ink-3)] mb-6">The page you are looking for does not exist or has been moved.</p>
        <Link to="/companies" className="px-6 py-2 bg-[var(--navy)] text-white rounded-lg text-sm font-medium hover:bg-[var(--navy-2)] transition-colors">
          Go to Companies
        </Link>
      </div>
    </div>
  );
}
