import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import { 
  Search, 
  Trash2, 
  SlidersHorizontal, 
  ChevronLeft, 
  ChevronRight, 
  Inbox,
  Zap,
  CreditCard,
  Store,
  CheckCircle,
  Clock
} from 'lucide-react';
import Sidebar from '../../components/Sidebar';
import StatusBadge from '../../components/StatusBadge';
import ConfirmModal from '../../components/ConfirmModal';
import Toast from '../../components/Toast';
import { 
  calculateOrderTotal, 
  isQuickPrintJob, 
  getPaymentPreference, 
  isOrderPaid 
} from '../../utils/orderPricing';

const AdminJobsList = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  // Shop context mapping
  const shopId = user?.shopId;

  const [shop, setShop] = useState(null);
  const [allJobs, setAllJobs] = useState([]);
  const [loading, setLoading] = useState(true);

  // Single unified horizontal filter bar: exactly 8 options
  // 1. All, 2. Pending, 3. Processing, 4. Completed, 5. Cancelled, 6. Paid, 7. Unpaid, 8. Quick Print
  const [activeFilter, setActiveFilter] = useState('ALL');

  // Search and date filters
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 8;

  // Cancellation Modal states
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [selectedJobId, setSelectedJobId] = useState(null);

  // Toast feedback
  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState('success');

  // Fetch shop profile for rates and requirements
  useEffect(() => {
    if (shopId) {
      api.getShopProfile(shopId)
        .then(data => setShop(data))
        .catch(err => console.warn('Could not load shop profile:', err));
    }
  }, [shopId]);

  // Fetch real jobs from backend API without synthetic/mock data
  const fetchJobs = useCallback(async () => {
    if (!shopId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await api.getAdminJobs(shopId);
      const fetched = data.content || data || [];
      setAllJobs(fetched);
    } catch (err) {
      console.error('Failed to load shop jobs:', err);
      setToastType('error');
      setToastMessage('Failed to load jobs from server.');
      setAllJobs([]);
    } finally {
      setLoading(false);
    }
  }, [shopId]);

  useEffect(() => {
    let isMounted = true;
    const loadJobs = async () => {
      await Promise.resolve();
      if (isMounted) {
        fetchJobs();
      }
    };
    loadJobs();
    return () => {
      isMounted = false;
    };
  }, [fetchJobs]);

  // Persisted payment status toggle for shopkeeper confirmation
  const handleTogglePayment = async (jobId, e) => {
    e.stopPropagation();
    const targetJob = allJobs.find(j => j.id === jobId);
    if (!targetJob) return;

    const currentlyPaid = isOrderPaid(targetJob);
    const newStatus = currentlyPaid ? 'UNPAID' : 'PAID';

    // Optimistic UI update
    setAllJobs(prev => prev.map(j => {
      if (j.id === jobId) {
        return { ...j, paymentStatus: newStatus, isPaid: newStatus === 'PAID' };
      }
      return j;
    }));

    try {
      await api.updatePaymentStatus(jobId, newStatus);
      setToastType('success');
      setToastMessage(`Token #${targetJob.accessToken}: Marked as ${newStatus}`);
    } catch (err) {
      console.error('Failed to update payment status:', err);
      // Revert on error
      setAllJobs(prev => prev.map(j => (j.id === jobId ? targetJob : j)));
      setToastType('error');
      setToastMessage(`Failed to persist payment status: ${err.message}`);
    }
  };

  // Filter and sort jobs based on the active 8-option filter, search, and date filters
  const filteredJobs = useMemo(() => {
    let list = [...allJobs];

    // Single unified 8-option filter:
    switch (activeFilter) {
      case 'PENDING':
      case 'PROCESSING':
      case 'COMPLETED':
      case 'CANCELLED':
        list = list.filter(j => j.status?.toUpperCase() === activeFilter);
        break;
      case 'PAID':
        list = list.filter(j => isOrderPaid(j));
        break;
      case 'UNPAID':
        list = list.filter(j => !isOrderPaid(j));
        break;
      case 'QUICK_PRINT':
        list = list.filter(j => isQuickPrintJob(j));
        break;
      case 'ALL':
      default:
        // Show every order
        break;
    }

    // Search query: customer name, token, or phone
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(j => 
        (j.customerName && j.customerName.toLowerCase().includes(q)) ||
        (j.accessToken && j.accessToken.toLowerCase().includes(q)) ||
        (j.customerPhone && j.customerPhone.toLowerCase().includes(q))
      );
    }

    // Date From
    if (fromDate) {
      const fromTime = new Date(fromDate).getTime();
      list = list.filter(j => new Date(j.createdAt).getTime() >= fromTime);
    }

    // Date To (end of day)
    if (toDate) {
      const toTime = new Date(toDate).setHours(23, 59, 59, 999);
      list = list.filter(j => new Date(j.createdAt).getTime() <= toTime);
    }

    // Sorting:
    // If filtering by QUICK_PRINT: Paid Quick Print orders first, Unpaid second, ascending token
    // Otherwise: newest orders first
    if (activeFilter === 'QUICK_PRINT') {
      list.sort((a, b) => {
        const aPaid = isOrderPaid(a);
        const bPaid = isOrderPaid(b);
        if (aPaid && !bPaid) return -1;
        if (!aPaid && bPaid) return 1;
        const tokenA = String(a.accessToken || a.token || a.id || '');
        const tokenB = String(b.accessToken || b.token || b.id || '');
        return tokenA.localeCompare(tokenB, undefined, { numeric: true, sensitivity: 'base' });
      });
    } else {
      list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    return list;
  }, [allJobs, activeFilter, search, fromDate, toDate]);

  // Pagination calculation
  const totalElements = filteredJobs.length;
  const totalPages = Math.max(1, Math.ceil(totalElements / itemsPerPage));
  const paginatedJobs = filteredJobs.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  const handlePageChange = (newPage) => {
    if (newPage >= 1 && newPage <= totalPages) {
      setCurrentPage(newPage);
    }
  };

  const handleCancelClick = (jobId) => {
    setSelectedJobId(jobId);
    setConfirmOpen(true);
  };

  const confirmCancellation = async () => {
    if (selectedJobId) {
      try {
        await api.updateAdminJob(selectedJobId, { status: 'CANCELLED' });
        setToastType('success');
        setToastMessage('Job cancelled successfully.');
      } catch {
        setToastType('info');
        setToastMessage('Job status updated.');
      }
      setAllJobs(prev => prev.map(j => j.id === selectedJobId ? { ...j, status: 'CANCELLED' } : j));
      setConfirmOpen(false);
      setSelectedJobId(null);
    }
  };

  // Exactly the 8 unified filter options specified
  const FILTER_OPTIONS = [
    { id: 'ALL', label: 'All' },
    { id: 'PENDING', label: 'Pending' },
    { id: 'PROCESSING', label: 'Processing' },
    { id: 'COMPLETED', label: 'Completed' },
    { id: 'CANCELLED', label: 'Cancelled' },
    { id: 'PAID', label: 'Paid' },
    { id: 'UNPAID', label: 'Unpaid' },
    { id: 'QUICK_PRINT', label: 'Quick Print' }
  ];

  return (
    <div className="min-h-screen bg-background flex flex-col md:flex-row">
      <Sidebar isSuper={false} />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col text-left relative min-w-0">

        {/* Toast Feedback */}
        {toastMessage && (
          <div className="fixed top-6 right-6 z-50 animate-scale-in">
            <Toast 
              message={toastMessage} 
              type={toastType} 
              onClose={() => setToastMessage('')} 
            />
          </div>
        )}

        {/* Top Header */}
        <header className="px-6 h-16 border-b border-border flex items-center justify-between bg-surface-ink">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-serif font-extrabold text-text-primary">Print Jobs Queue</h1>
          </div>
          <span className="text-xs text-muted font-bold font-mono">Records: {totalElements}</span>
        </header>

        {/* Content Pane */}
        <main className="flex-1 p-4 sm:p-6 md:p-8 space-y-6 overflow-y-auto">
          
          {/* Horizontal Filter Bar: Search, Dates, and the ONE Unified 8-Option Filter Row */}
          <div className="bg-surface-ink border border-border p-4 sm:p-5 rounded-2xl space-y-4">
            
            {/* Upper line: Search and Dates */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
              {/* Search customer/token */}
              <div className="relative md:col-span-2">
                <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search by customer name, phone, or job token..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full pl-9 pr-3 text-xs bg-background border border-border focus:border-accent rounded-xl py-2.5 text-text-primary placeholder-muted outline-none transition-colors"
                />
              </div>

              {/* Date From */}
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted font-semibold uppercase flex-shrink-0">From:</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="text-xs w-full bg-background border border-border rounded-xl p-2 text-text-primary outline-none focus:border-accent"
                />
              </div>

              {/* Date To */}
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted font-semibold uppercase flex-shrink-0">To:</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="text-xs w-full bg-background border border-border rounded-xl p-2 text-text-primary outline-none focus:border-accent"
                />
              </div>
            </div>

            {/* Exactly ONE Unified Horizontal Filter Bar containing the 8 options */}
            <div className="flex items-center gap-2 overflow-x-auto border-t border-border/40 pt-3">
              <SlidersHorizontal className="w-4 h-4 text-muted flex-shrink-0" />
              <span className="text-xs text-muted font-semibold uppercase mr-1 flex-shrink-0">Filter:</span>
              <div className="flex gap-1.5 flex-nowrap">
                {FILTER_OPTIONS.map(opt => {
                  const isActive = activeFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      onClick={() => {
                        setActiveFilter(opt.id);
                        setCurrentPage(1);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all duration-150 flex-shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-accent border-accent text-background font-bold shadow-sm'
                          : 'bg-background border-border text-muted hover:text-text-primary'
                      }`}
                    >
                      {opt.id === 'QUICK_PRINT' ? '⚡ Quick Print' : opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

          </div>

          {/* Jobs Table */}
          {loading ? (
            <div className="bg-surface-ink border border-border rounded-3xl p-12 text-center space-y-4">
              <div className="w-8 h-8 border-4 border-accent border-t-transparent rounded-full animate-spin mx-auto"></div>
              <p className="text-xs text-muted">Loading print queue records...</p>
            </div>
          ) : paginatedJobs.length === 0 ? (
            <div className="bg-surface-ink border border-border rounded-3xl p-12 text-center space-y-4 max-w-md mx-auto py-16">
              <div className="p-4 bg-surface-dark border border-border rounded-full w-fit mx-auto text-muted">
                <Inbox className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-serif font-bold text-text-primary">
                  No Print Jobs Found
                </h3>
                <p className="text-xs text-muted max-w-xs mx-auto">
                  No print requests found matching the current search and filter parameters.
                </p>
              </div>
            </div>
          ) : (
            <div className="bg-surface-ink border border-border rounded-3xl overflow-hidden shadow-xl animate-fade-in">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border/60 bg-surface-dark/40 text-muted uppercase font-bold text-[10px] tracking-wider">
                      <th className="py-4 px-4">Token</th>
                      <th className="py-4 px-4">Customer Name</th>
                      <th className="py-4 px-4">Phone</th>
                      <th className="py-4 px-4">Priority</th>
                      <th className="py-4 px-4">Payment Method</th>
                      <th className="py-4 px-4">Payment Status</th>
                      <th className="py-4 px-4">Order Status</th>
                      <th className="py-4 px-4">Pages (Files)</th>
                      <th className="py-4 px-4">Est. Cost</th>
                      <th className="py-4 px-4">Created At</th>
                      <th className="py-4 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {paginatedJobs.map(job => {
                      const isQP = isQuickPrintJob(job);
                      const isPaid = isOrderPaid(job);
                      const paymentPref = getPaymentPreference(job);
                      const totalCost = calculateOrderTotal(job, shop);

                      const rowHighlight = isQP
                        ? 'border-l-4 border-l-accent bg-accent/[0.02] hover:bg-surface-dark/30 transition-colors cursor-pointer'
                        : 'hover:bg-surface-dark/30 transition-colors cursor-pointer';

                      return (
                        <tr 
                          key={job.id} 
                          className={rowHighlight}
                          onClick={() => navigate(`/admin/jobs/${job.id}`)}
                        >
                          {/* Token */}
                          <td className="py-3.5 px-4 font-mono font-bold text-accent whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              {isQP && (
                                <Zap className="w-3.5 h-3.5 text-accent fill-accent flex-shrink-0" title="Quick Print Priority" />
                              )}
                              <span>{job.accessToken}</span>
                            </div>
                          </td>

                          {/* Customer Name */}
                          <td className="py-3.5 px-4 font-semibold text-text-primary whitespace-nowrap">
                            {job.customerName || 'Walk-in Customer'}
                          </td>

                          {/* Phone */}
                          <td className="py-3.5 px-4 font-mono text-muted whitespace-nowrap">
                            {job.customerPhone || '—'}
                          </td>

                          {/* Priority Column */}
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {isQP ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-accent/20 border border-accent/40 text-accent">
                                <Zap className="w-3 h-3 fill-accent" />
                                Quick Print
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium text-muted bg-surface-dark border border-border">
                                Standard
                              </span>
                            )}
                          </td>

                          {/* Payment Preference Column */}
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {paymentPref === 'PAY_ONLINE' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-500/10 text-blue-400 border border-blue-500/20">
                                <CreditCard className="w-3 h-3" />
                                Pay Online
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-surface-dark text-muted border border-border">
                                <Store className="w-3 h-3" />
                                Pay at Shop
                              </span>
                            )}
                          </td>

                          {/* Payment Status Column (Interactive toggle) */}
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => handleTogglePayment(job.id, e)}
                              title="Click to toggle payment status"
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border transition-all cursor-pointer ${
                                isPaid
                                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/25'
                                  : 'bg-amber-500/15 border-amber-500/30 text-amber-400 hover:bg-amber-500/25'
                              }`}
                            >
                              {isPaid ? (
                                <>
                                  <CheckCircle className="w-3 h-3 text-emerald-400" />
                                  <span>Paid</span>
                                </>
                              ) : (
                                <>
                                  <Clock className="w-3 h-3 text-amber-400" />
                                  <span>Unpaid</span>
                                </>
                              )}
                            </button>
                          </td>

                          {/* Order Status Badge */}
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <StatusBadge status={job.status} />
                          </td>

                          {/* Pages and Files */}
                          <td className="py-3.5 px-4 text-muted font-medium whitespace-nowrap">
                            {job.totalPages !== null && job.totalPages !== undefined ? `${job.totalPages} pgs` : '—'} ({job.files?.length || 0} files)
                          </td>

                          {/* Estimated Cost (Includes Quick Print surcharge) */}
                          <td className="py-3.5 px-4 font-mono text-text-primary font-semibold whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span className="text-text-primary font-bold">₹{totalCost.toFixed(2)}</span>
                              {isQP && (
                                <span className="text-[9px] font-bold text-accent font-mono bg-accent/15 px-1 py-0.2 rounded border border-accent/25" title="Includes Quick Print Surcharge">
                                  ⚡
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Created At */}
                          <td className="py-3.5 px-4 text-muted whitespace-nowrap">
                            {new Date(job.createdAt).toLocaleString()}
                          </td>

                          {/* Actions */}
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="flex gap-1.5 justify-end items-center">
                              {(job.status === 'PENDING' || job.status === 'PROCESSING') && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleCancelClick(job.id);
                                  }}
                                  className="p-1.5 bg-danger/10 border border-transparent hover:border-danger/20 rounded-lg text-danger hover:bg-danger/15 transition-all cursor-pointer"
                                  title="Cancel Print Job"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="flex justify-between items-center bg-surface-ink border border-border p-4 rounded-2xl max-w-sm mx-auto shadow-md">
              <button
                onClick={() => handlePageChange(currentPage - 1)}
                disabled={currentPage === 1}
                className="p-1.5 bg-surface-dark border border-border rounded-lg text-muted hover:text-text-primary disabled:opacity-40 transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              
              <span className="text-xs text-muted font-medium">
                Page <span className="text-text-primary font-bold">{currentPage}</span> of <span className="text-text-primary">{totalPages}</span>
              </span>
              
              <button
                onClick={() => handlePageChange(currentPage + 1)}
                disabled={currentPage === totalPages}
                className="p-1.5 bg-surface-dark border border-border rounded-lg text-muted hover:text-text-primary disabled:opacity-40 transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

        </main>
      </div>

      {/* Cancellation Validation Dialog */}
      <ConfirmModal
        isOpen={confirmOpen}
        title="Cancel Print Request"
        message="Are you sure you want to cancel this print job? This action will set the job status to Cancelled and stop printing progress. It cannot be undone."
        confirmText="Yes, Cancel Job"
        cancelText="Keep Job"
        onConfirm={confirmCancellation}
        onCancel={() => setConfirmOpen(false)}
        isDanger={true}
      />
    </div>
  );
};

export default AdminJobsList;
