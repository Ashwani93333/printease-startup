import React, { useState, useRef, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { api } from '../../services/api';
import { 
  ArrowLeft, 
  User, 
  Check, 
  Trash2, 
  Send, 
  FileText, 
  Image, 
  Wifi, 
  Plus, 
  Lock, 
  CheckCircle2, 
  Copy, 
  ArrowRight,
  MapPin,
  Phone,
  Mail,
  Clock,
  CheckCircle,
  Info,
  Crop as CropIcon,
  RotateCcw,
  RotateCw,
  X,
  Zap,
  CreditCard,
  Store
} from 'lucide-react';
import Navbar from '../../components/Navbar';
import { PDFDocument } from 'pdf-lib';
import Cropper from 'react-cropper';
import 'cropperjs/dist/cropper.css';
import { 
  getQuickPrintFee 
} from '../../utils/orderPricing';

// Client-side PDF page counter helper + format converter
const QUICK_PRINT_FEE = 20;

const getFilePageCount = async (file) => {
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    try {
      const arrayBuffer = await file.arrayBuffer();
      const pdfDoc = await PDFDocument.load(arrayBuffer, { ignoreEncryption: true });
      const pageCount = pdfDoc.getPageCount();
      return pageCount > 0 ? pageCount : 1;
    } catch (e) {
      console.error("Error parsing PDF pages with pdf-lib", e);
      // Fallback: guess based on file size (approx 100KB per page) if parsing fails
      return Math.max(1, Math.ceil(file.size / 102400));
    }
  } else if (file.type.startsWith('image/')) {
    return 1;
  } else {
    // Other formats: guess based on file size (approx 100KB per page)
    return Math.max(1, Math.ceil(file.size / 102400));
  }
};

const generateId = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    var r = Math.random() * 16 | 0, v = c == 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
};

const UploadPage = () => {
  const { slug } = useParams();
  const navigate = useNavigate();

  const [shop, setShop] = useState(null);
  const [loadingShop, setLoadingShop] = useState(true);

  // States
  const [files, setFiles] = useState([]);
  const [dragActive, setDragActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  
  // Contact details states
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [quickPrintEnabled, setQuickPrintEnabled] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('PAY_AT_SHOP'); // 'PAY_AT_SHOP' | 'PAY_ONLINE'

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successData, setSuccessData] = useState(null);
  const [copied, setCopied] = useState(false);

  const fileInputRef = useRef(null);

  // Image editing states
  const [editingFile, setEditingFile] = useState(null);
  const [editingFileUrl, setEditingFileUrl] = useState(null);
  const cropperRef = useRef(null);

  const openImageEditor = (fileObj) => {
    setEditingFile(fileObj);
    setEditingFileUrl(URL.createObjectURL(fileObj.originalFile));
  };

  const closeImageEditor = () => {
    if (editingFileUrl) URL.revokeObjectURL(editingFileUrl);
    setEditingFile(null);
    setEditingFileUrl(null);
  };

  const applyImageEdit = () => {
    if (typeof cropperRef.current?.cropper !== 'undefined') {
      const cropper = cropperRef.current.cropper;
      const canvas = cropper.getCroppedCanvas();
      if (!canvas) return;

      canvas.toBlob((blob) => {
        if (!blob) {
          console.error('Canvas is empty');
          return;
        }
        
        const newFileName = editingFile.name.replace(/\.[^/.]+$/, "") + "-edited.jpg";
        const newFile = new File([blob], newFileName, { type: 'image/jpeg' });
        
        setFiles(prev => prev.map(f => {
          if (f.id === editingFile.id) {
            return {
              ...f,
              originalFile: newFile,
              name: newFileName,
              size: newFile.size,
              type: newFile.type
            };
          }
          return f;
        }));
        
        closeImageEditor();
      }, 'image/jpeg', 0.9);
    }
  };

  // Fetch shop and Increment visitor/scan count on mount
  useEffect(() => {
    const fetchShop = async () => {
      try {
        const data = await api.getShopBySlug(slug);
        setShop(data);
        await api.incrementQrVisit(slug);
      } catch (err) {
        console.error('Failed to load shop:', err);
      } finally {
        setLoadingShop(false);
      }
    };
    fetchShop();
  }, [slug]);

  if (loadingShop) {
    return (
      <div className="min-h-screen bg-background flex flex-col justify-between">
        <Navbar />
        <main className="flex-1 flex items-center justify-center">
          <div className="w-8 h-8 border-4 border-accent border-t-transparent rounded-full animate-spin"></div>
        </main>
      </div>
    );
  }

  if (!shop) {
    return (
      <div className="min-h-screen bg-background flex flex-col justify-between">
        <Navbar />
        <main className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
          <h2 className="text-2xl font-serif font-bold text-text-primary">Shop Not Found</h2>
          <Link to="/shops" className="px-5 py-2.5 rounded-xl bg-accent text-background font-semibold text-sm hover:bg-accent-hover transition-colors">
            Back to Directory
          </Link>
        </main>
      </div>
    );
  }

  // Handle file drop or selection
  const handleFileSelection = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    
    let selectedFiles = [];
    if (e.target.files) {
      selectedFiles = Array.from(e.target.files);
    } else if (e.dataTransfer && e.dataTransfer.files) {
      selectedFiles = Array.from(e.dataTransfer.files);
    }

    if (!selectedFiles.length) return;

    // Total files check
    if (files.length + selectedFiles.length > shop.requirements.maxFilesPerJob) {
      setErrorMsg(`Maximum of ${shop.requirements.maxFilesPerJob} files allowed per job.`);
      return;
    }

    const validatedList = [];
    for (const file of selectedFiles) {
      const ext = file.name.split('.').pop().toUpperCase();
      if (!shop.requirements.acceptedFormats.includes(ext)) {
        setErrorMsg(`File type ".${ext.toLowerCase()}" is not accepted by this shop.`);
        continue;
      }

      const sizeMb = file.size / (1024 * 1024);
      if (sizeMb > shop.requirements.maxFileSizeMb) {
        setErrorMsg(`"${file.name}" exceeds the maximum file size of ${shop.requirements.maxFileSizeMb}MB.`);
        continue;
      }

      // Calculate or estimate pages
      const pageCount = await getFilePageCount(file);

      validatedList.push({
        id: generateId(),
        name: file.name,
        size: file.size,
        type: file.type,
        pageCount: pageCount,
        colorPrint: false, // default B&W
        copies: 1,
        doubleSided: false,
        originalFile: file
      });
    }

    setFiles(prev => [...prev, ...validatedList]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const removeFile = (id) => {
    setFiles(prev => prev.filter(f => f.id !== id));
  };

  const updateFileOption = (id, key, value) => {
    setFiles(prev => prev.map(f => f.id === id ? { ...f, [key]: value } : f));
  };

  // Cost calculation
  const quickPrintFee = getQuickPrintFee(shop);
  const baseCost = files.reduce((sum, f) => {
    const price = f.colorPrint 
      ? shop.requirements.pricePerPageColor 
      : shop.requirements.pricePerPageBW;
    return sum + (f.pageCount * price * f.copies);
  }, 0);
  const totalCost = baseCost + (quickPrintEnabled && files.length > 0 ? quickPrintFee : 0);

  const handleDirectSubmit = async () => {
    setErrorMsg('');

    if (files.length === 0) {
      setErrorMsg('Please upload at least one document to print.');
      return;
    }

    setIsSubmitting(true);

    try {
      const formData = new FormData();
      const options = [];
      
      files.forEach((fileObj) => {
        formData.append('files', fileObj.originalFile);
        options.push({
          colorPrint: fileObj.colorPrint,
          copies: fileObj.copies,
          doubleSided: fileObj.doubleSided
        });
      });

      if (specialInstructions && specialInstructions.trim()) {
        formData.append('specialInstructions', specialInstructions.trim());
      }
      formData.append('priority', quickPrintEnabled ? 'QUICK_PRINT' : 'STANDARD');
      formData.append('paymentPreference', paymentMethod);
      formData.append('options', JSON.stringify(options));

      const response = await api.submitPrintJob(slug, formData);
      // Save slug so TrackJobPage can auto-load with just the token
      localStorage.setItem('last_shop_slug', slug);
      setSuccessData({
        token: response.trackingToken || response.token || response.accessToken,
        job: response,
        quickPrint: response.priority === 'QUICK_PRINT' || quickPrintEnabled,
        paymentMethod: response.paymentPreference || paymentMethod,
        totalCost: response.estimatedCost || totalCost
      });
    } catch (err) {
      setErrorMsg(err.message || 'Failed to submit the print job.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyToClipboard = () => {
    if (successData) {
      navigator.clipboard.writeText(successData.token);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const formatBytes = (bytes) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  return (
    <div className="min-h-screen bg-background flex flex-col justify-between">
      <div>
        <Navbar />

        <main className="max-w-6xl mx-auto px-4 py-8 space-y-6 text-left animate-fade-in">
          {/* Back button */}
          <div className="text-left">
            <Link 
              to="/" 
              className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-text-primary transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Home
            </Link>
          </div>

          {!successData ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Column: Upload Form Flow */}
              <div className="lg:col-span-7 space-y-6">
                {/* Header Details with dynamic Wifi/Connection badge */}
                <div className="flex items-center justify-between border-b border-border/40 pb-4">
                  <div className="space-y-1">
                    <h1 className="text-2xl font-sans font-extrabold text-text-primary leading-tight">
                      Upload Files
                    </h1>
                    <p className="text-xs text-muted">
                      Privacy first - Quick & Easy Printing to {shop.name}
                    </p>
                  </div>
                  
                  <div className="flex items-center gap-1.5 bg-[#E6F4EA] text-[#137333] px-3 py-1 rounded-full text-xs font-bold shadow-sm">
                    <Wifi className="w-3.5 h-3.5" />
                    <span>Good</span>
                  </div>
                </div>

                {/* Form errors */}
                {errorMsg && (
                  <div className="p-3 bg-danger/10 border border-danger/25 text-xs font-semibold text-danger rounded-xl animate-fade-in">
                    {errorMsg}
                  </div>
                )}

                {/* Redesigned Drag & Drop Area */}
                <div 
                  onClick={() => fileInputRef.current.click()}
                  onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => { e.preventDefault(); setDragActive(false); handleFileSelection(e); }}
                  className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all duration-200 ${
                    dragActive 
                      ? 'border-[#0F9F87] bg-[#0F9F87]/5' 
                      : 'border-[#0F9F87]/40 bg-surface-ink hover:border-[#0F9F87] hover:bg-surface-dark/20'
                  }`}
                >
                  <input 
                    type="file" 
                    ref={fileInputRef} 
                    className="hidden" 
                    multiple 
                    accept={shop.requirements.acceptedFormats.map(ext => `.${ext.toLowerCase()}`).join(',')}
                    onChange={handleFileSelection} 
                  />
                  <div className="flex items-center justify-center gap-2 text-[#0F9F87] hover:text-[#0D8D77] font-bold text-sm">
                    <Plus className="w-5 h-5" />
                    <span>Add More Files</span>
                  </div>
                </div>

                {/* Selected Files section */}
                {files.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="text-xs font-semibold tracking-wider text-muted uppercase">
                      Selected Files ({files.length})
                    </h3>

                    <div className="space-y-4">
                      {files.map((fileObj) => {
                        const isImage = fileObj.type?.startsWith('image/');
                        return (
                          <div 
                            key={fileObj.id} 
                            className="bg-surface-ink border border-border rounded-2xl p-4 space-y-3 shadow-sm animate-scale-in"
                          >
                            {/* File info row */}
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                {/* File icon with check badge */}
                                <div className="relative flex-shrink-0">
                                  <div className="p-2 bg-surface-dark rounded-xl border border-border">
                                    {isImage ? (
                                      <Image className="w-5 h-5 text-[#0F9F87]" />
                                    ) : (
                                      <FileText className="w-5 h-5 text-blue-400" />
                                    )}
                                  </div>
                                  <div className="absolute -bottom-1 -right-1 bg-[#2DB87A] text-text-primary rounded-full p-0.5 border border-surface-ink">
                                    <Check className="w-2.5 h-2.5 stroke-[3px]" />
                                  </div>
                                </div>
                                
                                <div className="min-w-0 text-left">
                                  <p className="text-xs font-bold text-text-primary truncate max-w-[180px] sm:max-w-[240px]">
                                    {fileObj.name}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted">
                                    <span>{formatBytes(fileObj.size)}</span>
                                    <span className="bg-[#E6F7F0] text-[#00A884] px-2 py-0.5 rounded text-[9px] font-bold">
                                      {fileObj.pageCount} {fileObj.pageCount === 1 ? 'Page' : 'Pages'}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              {/* B&W vs Color button & Delete button */}
                              <div className="flex items-center gap-2 flex-shrink-0">
                                {isImage && (
                                  <button
                                    type="button"
                                    onClick={() => openImageEditor(fileObj)}
                                    className="px-2 py-1 bg-surface-dark border border-border text-xs font-bold rounded-lg text-text-primary hover:bg-accent/10 hover:text-accent transition-colors flex items-center gap-1"
                                    title="Edit Image"
                                  >
                                    <CropIcon className="w-3.5 h-3.5" />
                                    <span className="hidden sm:inline">Edit</span>
                                  </button>
                                )}
                                <div className="flex bg-surface-dark p-0.5 rounded-lg border border-border">
                                  <button
                                    type="button"
                                    onClick={() => updateFileOption(fileObj.id, 'colorPrint', false)}
                                    className={`px-3 py-1 rounded-md text-[10px] font-extrabold uppercase transition-all select-none ${
                                      !fileObj.colorPrint 
                                        ? 'bg-white text-black shadow-sm' 
                                        : 'text-muted hover:text-text-primary'
                                    }`}
                                  >
                                    B&W
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => updateFileOption(fileObj.id, 'colorPrint', true)}
                                    className={`px-3 py-1 rounded-md text-[10px] font-extrabold uppercase transition-all select-none ${
                                      fileObj.colorPrint 
                                        ? 'bg-white text-black shadow-sm' 
                                        : 'text-muted hover:text-text-primary'
                                    }`}
                                  >
                                    Color
                                  </button>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => removeFile(fileObj.id)}
                                  className="p-1.5 hover:bg-danger/10 text-muted hover:text-danger rounded-lg transition-colors border border-transparent hover:border-danger/15"
                                  title="Remove File"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            {/* Line divider */}
                            <div className="border-t border-border/40"></div>

                            {/* File options row */}
                            <div className="flex items-center justify-between">
                              {/* Copies count */}
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] text-muted font-medium">Copies</span>
                                <div className="flex items-center bg-surface-dark border border-border rounded-lg select-none">
                                  <button
                                    type="button"
                                    onClick={() => updateFileOption(fileObj.id, 'copies', Math.max(1, fileObj.copies - 1))}
                                    className="px-2 py-0.5 text-muted hover:text-text-primary font-extrabold text-sm"
                                  >
                                    -
                                  </button>
                                  <span className="text-[11px] font-bold text-text-primary font-mono w-4 text-center">
                                    {fileObj.copies}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => updateFileOption(fileObj.id, 'copies', fileObj.copies + 1)}
                                    className="px-2 py-0.5 text-muted hover:text-text-primary font-extrabold text-sm"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>

                              {/* Separator line */}
                              <div className="h-4 border-l border-border/50"></div>

                              {/* Double sided switch */}
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] text-muted font-medium">Double-sided</span>
                                <label className="relative inline-flex items-center cursor-pointer">
                                  <input 
                                    type="checkbox" 
                                    checked={fileObj.doubleSided} 
                                    onChange={(e) => updateFileOption(fileObj.id, 'doubleSided', e.target.checked)} 
                                    className="sr-only peer" 
                                  />
                                  <div className="w-8 h-4.5 bg-surface-dark peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-muted after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-[#00A884]"></div>
                                </label>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Optional Special Instructions */}
                {files.length > 0 && (
                  <div className="space-y-1.5 text-left mt-6 animate-fade-in">
                    <label className="text-[10px] text-muted font-bold block uppercase tracking-wider">
                      Special Instructions (Optional)
                    </label>
                    <textarea
                      rows="2"
                      placeholder="e.g. Staple corner, landscape layout, double-sided details..."
                      value={specialInstructions}
                      onChange={(e) => setSpecialInstructions(e.target.value)}
                      className="w-full bg-surface-dark border border-border focus:border-accent rounded-xl p-3 text-xs text-text-primary placeholder-muted focus:outline-none transition-colors duration-150 resize-none"
                    />
                  </div>
                )}

                {/* Optional Quick Print Priority control */}
                {files.length > 0 && (
                  <div className={`mt-6 rounded-2xl border transition-all duration-200 p-4 sm:p-5 ${
                    quickPrintEnabled 
                      ? 'bg-gradient-to-r from-accent/10 via-surface-ink to-surface-ink border-accent/60 shadow-lg' 
                      : 'bg-surface-ink border-border hover:border-border/80'
                  }`}>
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-3">
                        <div className={`p-2.5 rounded-xl border flex-shrink-0 transition-colors ${
                          quickPrintEnabled 
                            ? 'bg-accent/20 border-accent/40 text-accent' 
                            : 'bg-surface-dark border-border text-muted'
                        }`}>
                          <Zap className={`w-5 h-5 ${quickPrintEnabled ? 'fill-accent text-accent animate-pulse-subtle' : ''}`} />
                        </div>
                        <div className="space-y-1 text-left">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-bold text-text-primary tracking-wide">
                              Quick Print Priority
                            </h3>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase bg-accent/15 border border-accent/30 text-accent">
                              Priority Processing
                            </span>
                          </div>
                          <p className="text-xs text-muted leading-relaxed">
                            Optional priority service. Moves your documents into the priority processing queue for faster pickup. Ideal for urgent prints.
                          </p>
                          <p className="text-[10px] text-muted/80 italic">
                            Priority Processing prioritizes your order in the shop queue. Does not guarantee instant printing.
                          </p>
                        </div>
                      </div>

                      {/* Additional Charge & Toggle */}
                      <div className="flex flex-col items-end gap-2 flex-shrink-0">
                        <div className="flex items-center gap-1.5 bg-surface-dark px-2.5 py-1 rounded-lg border border-border">
                          <span className="text-[10px] text-muted font-bold uppercase">Add</span>
                          <span className="font-mono text-xs font-bold text-accent">+₹{quickPrintFee.toFixed(2)}</span>
                        </div>

                        <label className="relative inline-flex items-center cursor-pointer select-none">
                          <input 
                            type="checkbox" 
                            checked={quickPrintEnabled} 
                            onChange={(e) => setQuickPrintEnabled(e.target.checked)} 
                            className="sr-only peer" 
                            aria-label="Toggle Quick Print Priority Processing"
                          />
                          <div className="w-11 h-6 bg-surface-dark peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-accent border border-border peer-checked:border-accent"></div>
                        </label>
                      </div>
                    </div>
                  </div>
                )}

                {/* Payment Selection Section */}
                {files.length > 0 && (
                  <div className="mt-6 rounded-2xl border border-border bg-surface-ink p-4 sm:p-5 space-y-3 animate-fade-in text-left">
                    <div className="flex items-center justify-between border-b border-border/40 pb-3">
                      <div className="flex items-center gap-2">
                        <CreditCard className="w-4 h-4 text-accent" />
                        <h3 className="text-xs sm:text-sm font-bold text-text-primary tracking-wide">
                          Payment Preference
                        </h3>
                      </div>
                      <span className="text-[10px] text-muted uppercase font-bold tracking-wider">
                        Select Option
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      {/* Option 1: Pay at Shop */}
                      <div
                        onClick={() => setPaymentMethod('PAY_AT_SHOP')}
                        className={`p-3.5 rounded-xl border cursor-pointer transition-all duration-150 flex flex-col justify-between space-y-2 select-none ${
                          paymentMethod === 'PAY_AT_SHOP'
                            ? 'border-accent bg-accent/5 ring-1 ring-accent/30 shadow-sm'
                            : 'border-border bg-surface-dark/40 hover:border-border/80 hover:bg-surface-dark/70'
                        }`}
                      >
                        <div className="flex items-start justify-between">
                          <div className="flex items-center gap-2">
                            <Store className={`w-4 h-4 ${paymentMethod === 'PAY_AT_SHOP' ? 'text-accent' : 'text-muted'}`} />
                            <span className="text-xs font-bold text-text-primary">Pay at Shop</span>
                          </div>
                          <div className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                            paymentMethod === 'PAY_AT_SHOP' ? 'border-accent bg-accent' : 'border-muted/50'
                          }`}>
                            {paymentMethod === 'PAY_AT_SHOP' && <div className="w-1.5 h-1.5 rounded-full bg-background"></div>}
                          </div>
                        </div>
                        <p className="text-[11px] text-muted leading-relaxed">
                          Settle payment via Cash or UPI at the counter when collecting your prints.
                        </p>
                        <span className="text-[9px] font-bold text-accent font-mono block">
                          Pay at Counter
                        </span>
                      </div>

                      {/* Option 2: Pay Online (Placeholder) */}
                      <div
                        onClick={() => setPaymentMethod('PAY_ONLINE')}
                        className={`p-3.5 rounded-xl border cursor-pointer transition-all duration-150 flex flex-col justify-between space-y-2 select-none ${
                          paymentMethod === 'PAY_ONLINE'
                            ? 'border-accent bg-accent/5 ring-1 ring-accent/30 shadow-sm'
                            : 'border-border bg-surface-dark/40 hover:border-border/80 hover:bg-surface-dark/70'
                        }`}
                      >
                        <div className="flex items-start justify-between">
                          <div className="flex items-center gap-2">
                            <CreditCard className={`w-4 h-4 ${paymentMethod === 'PAY_ONLINE' ? 'text-accent' : 'text-muted'}`} />
                            <span className="text-xs font-bold text-text-primary">Pay Online</span>
                          </div>
                          <div className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                            paymentMethod === 'PAY_ONLINE' ? 'border-accent bg-accent' : 'border-muted/50'
                          }`}>
                            {paymentMethod === 'PAY_ONLINE' && <div className="w-1.5 h-1.5 rounded-full bg-background"></div>}
                          </div>
                        </div>
                        <p className="text-[11px] text-muted leading-relaxed">
                          Pay online via UPI or card. Instant payment verification.
                        </p>
                        <span className="text-[9px] font-bold text-emerald-400 font-mono block">
                          Instant Paid Status
                        </span>
                      </div>
                    </div>

                    {paymentMethod === 'PAY_ONLINE' && (
                      <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-[10px] text-emerald-300 flex items-start gap-2">
                        <CheckCircle className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0 mt-0.5" />
                        <span>Online Payment selected: Your order will be confirmed with PAID status immediately for testing and priority dispatch.</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Redesigned Bottom Bar */}
                <div className="flex items-stretch justify-between gap-4 mt-6 bg-surface-ink border border-border rounded-2xl overflow-hidden shadow-lg animate-fade-in">
                  {/* Cost summary block */}
                  <div className="flex-1 flex flex-col justify-center px-5 py-3 bg-surface-dark/40 text-left border-r border-border/40">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-muted font-bold uppercase tracking-wider block">Total</span>
                      {quickPrintEnabled && (
                        <span className="text-[9px] font-bold text-accent font-mono bg-accent/10 px-1.5 py-0.5 rounded border border-accent/20">
                          ⚡ Priority (+₹{quickPrintFee})
                        </span>
                      )}
                    </div>
                    <span className="text-2xl font-extrabold text-[#00A884] font-mono leading-none block my-1">
                      ₹{totalCost.toFixed(2)}
                    </span>
                    <span className="text-[9px] text-muted block">
                      {paymentMethod === 'PAY_ONLINE' 
                        ? (quickPrintEnabled ? 'Pay Online (Paid) · Includes priority fee' : 'Pay Online (Paid)')
                        : (quickPrintEnabled ? 'Includes priority fee · Pay at counter' : 'Pay at counter upon pickup')}
                    </span>
                  </div>

                  {/* Send Files action button */}
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleDirectSubmit}
                    className="flex-1.5 py-4 bg-[#00A884] hover:bg-[#009473] disabled:bg-[#00A884]/50 disabled:cursor-not-allowed text-black font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-2 hover:opacity-95 transition-all duration-150 active:scale-[0.98]"
                  >
                    {isSubmitting ? (
                      <div className="w-4 h-4 border-2 border-background border-t-transparent rounded-full animate-spin"></div>
                    ) : (
                      <Send className="w-4 h-4 fill-current rotate-45 -translate-y-0.5" />
                    )}
                    {isSubmitting ? 'Sending...' : 'Send Files'}
                  </button>
                </div>

                {/* Privacy protection footer banner */}
                <div className="flex items-center justify-center gap-1.5 text-[10px] text-muted py-2">
                  <Lock className="w-3.5 h-3.5 text-muted/80" />
                  <span>We value your privacy. No data is stored after printing.</span>
                </div>
              </div>

              {/* Right Column: Shop Info & Specifications */}
              <div className="lg:col-span-5 space-y-6">
                {/* Shop Info Card */}
                <div className="bg-surface-ink border border-border rounded-3xl p-6 text-left space-y-5 shadow-xl">
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="px-2.5 py-0.5 rounded bg-success/15 border border-success/20 text-xs text-success font-semibold flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        Currently Open
                      </span>
                      <span className="px-2.5 py-0.5 rounded bg-accent/15 border border-accent/20 text-xs text-accent font-semibold font-mono">
                        Verified Partner
                      </span>
                    </div>
                    
                    <h2 className="text-xl font-serif font-extrabold text-text-primary leading-tight">
                      {shop.name}
                    </h2>
                    
                    <p className="text-xs text-muted leading-relaxed">
                      {shop.description || 'Fast and high-quality document printing service provider. Connect with local shop admins, configure B&W or Color templates, specify stapling details, and get tokens immediately.'}
                    </p>
                  </div>

                  {/* Contacts Info List */}
                  {/* <div className="space-y-3 border-t border-border/40 pt-4 text-xs">
                    <div className="flex items-start gap-2.5 p-3 bg-surface-dark/40 border border-border rounded-xl">
                      <MapPin className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" />
                      <div className="space-y-0.5 min-w-0">
                        <span className="text-[10px] text-muted font-bold uppercase tracking-wider block">Address</span>
                        <p className="text-text-primary font-medium leading-relaxed break-words">{shop.address}</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="flex items-start gap-2.5 p-3 bg-surface-dark/40 border border-border rounded-xl">
                        <Phone className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" />
                        <div className="space-y-0.5 min-w-0">
                          <span className="text-[10px] text-muted font-bold uppercase tracking-wider block">Phone</span>
                          <p className="text-text-primary font-medium font-mono truncate">{shop.phone}</p>
                        </div>
                      </div>

                      <div className="flex items-start gap-2.5 p-3 bg-surface-dark/40 border border-border rounded-xl">
                        <Mail className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" />
                        <div className="space-y-0.5 min-w-0">
                          <span className="text-[10px] text-muted font-bold uppercase tracking-wider block">Email</span>
                          <p className="text-text-primary font-medium truncate">{shop.email}</p>
                        </div>
                      </div>
                    </div>
                  </div> */}
                </div>

                {/* Shop Specifications Card */}
                <div className="bg-surface-ink border border-border rounded-3xl p-6 text-left space-y-5 shadow-xl animate-fade-in stagger-1">
                  <h3 className="text-sm font-serif font-extrabold text-text-primary border-b border-border/40 pb-3 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-accent" />
                    Shop Specifications
                  </h3>

                  <div className="space-y-3.5 text-xs">
                    {/* Formats */}
                    <div className="space-y-1.5">
                      <span className="text-muted font-semibold block uppercase text-[10px]">Accepted Formats:</span>
                      <div className="flex flex-wrap gap-1.5">
                        {shop.requirements.acceptedFormats.map(fmt => (
                          <span key={fmt} className="px-2.5 py-1 rounded bg-surface-dark text-[10px] font-bold text-text-primary border border-border">
                            {fmt}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Page BW Pricing */}
                    <div className="flex justify-between items-center py-2 border-b border-border/40">
                      <span className="text-muted font-medium">B&W Rate (per page):</span>
                      <span className="font-mono text-text-primary font-bold text-sm">₹{shop.requirements.pricePerPageBW.toFixed(2)}</span>
                    </div>

                    {/* Page Color Pricing */}
                    <div className="flex justify-between items-center py-2 border-b border-border/40">
                      <span className="text-muted font-medium">Color Rate (per page):</span>
                      <span className="font-mono text-accent font-bold text-sm">₹{shop.requirements.pricePerPageColor.toFixed(2)}</span>
                    </div>

                    {/* File constraints */}
                    <div className="flex justify-between items-center py-2 border-b border-border/40">
                      <span className="text-muted font-medium">Max File Size:</span>
                      <span className="font-mono text-text-primary font-semibold">{shop.requirements.maxFileSizeMb} MB</span>
                    </div>

                    {/* Max files constraint */}
                    <div className="flex justify-between items-center py-2 border-b border-border/40">
                      <span className="text-muted font-medium">Max Files Per Job:</span>
                      <span className="font-mono text-text-primary font-semibold">{shop.requirements.maxFilesPerJob} Files</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 text-[10px] text-muted bg-surface-dark/40 p-2.5 rounded-lg border border-border/40">
                    <CheckCircle className="w-3.5 h-3.5 text-success flex-shrink-0" />
                    <span>Supports dual layouts and duplex orientation options.</span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Submission success card page */
            <div className="max-w-md mx-auto bg-surface-ink border border-border rounded-3xl p-8 text-center space-y-6 shadow-2xl animate-scale-in">
              <div className="flex justify-center">
                <div className="p-4 bg-success/10 text-success rounded-full border border-success/20 animate-bounce">
                  <CheckCircle2 className="w-12 h-12" />
                </div>
              </div>

              <div className="space-y-2">
                <h1 className="text-2xl font-serif font-extrabold text-text-primary">Job Submitted Successfully!</h1>
                <p className="text-xs text-muted">
                  Your files have been routed into the print queue of <span className="text-text-primary font-semibold">{shop.name}</span>.
                </p>
              </div>

              {/* Monospace token panel wrapper */}
              <div className="p-6 bg-surface-dark border border-border rounded-2xl max-w-sm mx-auto space-y-3.5">
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {successData.quickPrint && (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-accent/15 border border-accent/30 rounded-full text-xs font-bold text-accent animate-fade-in">
                      <Zap className="w-3.5 h-3.5 fill-current" />
                      Priority Processing Active
                    </div>
                  )}
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-surface-ink border border-border rounded-full text-[11px] font-semibold text-text-primary">
                    {successData.paymentMethod === 'PAY_ONLINE' ? (
                      <>
                        <CheckCircle className="w-3 h-3 text-emerald-400" />
                        <span className="text-emerald-400 font-bold">Paid (Online)</span>
                      </>
                    ) : (
                      <>
                        <Store className="w-3 h-3 text-accent" />
                        <span>Pay at Counter (Unpaid)</span>
                      </>
                    )}
                  </div>
                </div>
                <span className="text-[9px] text-muted font-bold tracking-widest uppercase block">YOUR TRACKING TOKEN</span>
                <div className="flex items-center justify-center gap-3">
                  <span className="font-mono text-3xl text-[#E8A838] font-extrabold text-glow-amber">
                    {successData.token}
                  </span>
                  <button 
                    onClick={copyToClipboard}
                    className="p-2 bg-surface-ink hover:bg-surface-ink/75 border border-border/80 hover:border-accent/40 rounded-lg text-muted hover:text-accent transition-all duration-150"
                    title="Copy Token"
                  >
                    {copied ? (
                      <span className="text-[10px] font-bold text-success">Copied!</span>
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
                <p className="text-[10px] text-muted leading-relaxed">
                  Save this token carefully — you will need to present it at the counter or search to track progress live.
                </p>
              </div>

               {/* Meme Photo attached */}
              <div className="flex justify-center my-2">
                <img src="/meme.jpg" alt="Success Meme" className="rounded-xl shadow-md border border-border max-h-40 object-contain w-full" />
              </div>

              <div className="flex flex-col sm:flex-row gap-3 justify-center max-w-sm mx-auto pt-2">
                <Link
                  to={`/track/${successData.token}`}
                  className="flex-1 py-3 text-xs font-bold uppercase tracking-wider bg-[#00A884] hover:bg-[#009473] text-black rounded-xl flex items-center justify-center gap-2 hover:shadow-lg transition-all duration-150 animate-pulse-subtle"
                >
                  Track My Job
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/"
                  className="flex-1 py-3 text-xs font-bold uppercase tracking-wider bg-surface-dark border border-border text-text-primary hover:bg-primary/20 rounded-xl transition-colors"
                >
                  Back to Home
                </Link>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Footer notice banner */}
      <footer className="border-t border-border bg-background py-6 mt-12 max-w-6xl mx-auto w-full px-4 sm:px-6 lg:px-8 text-center text-xs text-muted flex flex-col sm:flex-row justify-between items-center gap-4">
        <p>&copy; {new Date().getFullYear()} PrintEase SaaS platform. All rights reserved.</p>
        <div className="flex gap-4 font-semibold">
          <Link to="/" className="hover:text-text-primary">Home</Link>
        </div>
      </footer>

      {/* Image Editor Modal */}
      {editingFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-surface-ink border border-border rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col h-[80vh] sm:h-[90vh]">
            <div className="p-4 border-b border-border/40 flex justify-between items-center bg-surface-dark/40">
              <h3 className="text-lg font-bold text-text-primary truncate pr-4">Edit Image: {editingFile.name}</h3>
              <button onClick={closeImageEditor} className="p-1.5 hover:bg-surface-dark rounded-md text-muted hover:text-text-primary transition-colors flex-shrink-0">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="flex-1 bg-black/50 relative w-full overflow-hidden">
              <Cropper
                ref={cropperRef}
                src={editingFileUrl}
                style={{ height: '100%', width: '100%' }}
                initialAspectRatio={NaN}
                guides={true}
                viewMode={1}
                dragMode="move"
                background={false}
                autoCropArea={0.9}
                checkOrientation={false}
              />
            </div>

            <div className="p-4 border-t border-border/40 bg-surface-dark/40 flex flex-wrap justify-between items-center gap-3">
              <div className="flex gap-2">
                <button type="button" onClick={() => cropperRef.current?.cropper.rotate(-90)} className="flex items-center gap-1.5 px-3 py-2 bg-surface-ink border border-border rounded-lg text-xs font-bold text-text-primary hover:bg-surface-dark transition-colors">
                  <RotateCcw className="w-4 h-4" />
                  <span className="hidden sm:inline">Rotate Left</span>
                </button>
                <button type="button" onClick={() => cropperRef.current?.cropper.rotate(90)} className="flex items-center gap-1.5 px-3 py-2 bg-surface-ink border border-border rounded-lg text-xs font-bold text-text-primary hover:bg-surface-dark transition-colors">
                  <RotateCw className="w-4 h-4" />
                  <span className="hidden sm:inline">Rotate Right</span>
                </button>
                <button type="button" onClick={() => cropperRef.current?.cropper.reset()} className="flex items-center gap-1.5 px-3 py-2 bg-surface-ink border border-border rounded-lg text-xs font-bold text-text-primary hover:bg-surface-dark transition-colors">
                  Reset
                </button>
              </div>
              
              <div className="flex gap-2 ml-auto">
                <button type="button" onClick={closeImageEditor} className="px-5 py-2 text-xs font-bold bg-surface-ink border border-border rounded-lg text-text-primary hover:bg-surface-dark transition-colors">
                  Cancel
                </button>
                <button type="button" onClick={applyImageEdit} className="px-5 py-2 text-xs font-bold bg-accent hover:bg-accent-hover text-background rounded-lg transition-colors flex items-center gap-2">
                  <Check className="w-4 h-4" />
                  Apply Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default UploadPage;
