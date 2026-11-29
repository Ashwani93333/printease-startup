/**
 * Order Pricing and Metadata Utility
 * Provides centralized, consistent price calculation and metadata handling
 * across Customer Checkout, Shopkeeper Queue, and Order Detail.
 */

export const DEFAULT_QUICK_PRINT_SURCHARGE = 20;

/**
 * Returns the Quick Print fee for a shop/job.
 * Honors native job.priorityFee, shop.requirements.quickPrintFee, with fallback to default.
 */
export const getQuickPrintFee = (shop, job = null) => {
  if (job && job.priorityFee !== undefined && job.priorityFee !== null) {
    const fee = typeof job.priorityFee === 'number' ? job.priorityFee : parseFloat(job.priorityFee);
    if (!isNaN(fee) && fee > 0) return fee;
  }
  if (job) {
    const instructions = job.specialInstructions || job.printOptions?.specialInstructions || '';
    const match = instructions.match(/\[QUICK_PRINT:(\d+(?:\.\d+)?)\]/);
    if (match) return parseFloat(match[1]);
  }
  return shop?.requirements?.quickPrintFee ?? DEFAULT_QUICK_PRINT_SURCHARGE;
};

/**
 * Determines whether a job is marked as Quick Print Priority.
 */
export const isQuickPrintJob = (job) => {
  if (!job) return false;
  if (job.priority === 'QUICK_PRINT') return true;
  if (job.isQuickPrint === true || job.printOptions?.priority === 'QUICK_PRINT') return true;
  const instructions = job.specialInstructions || job.printOptions?.specialInstructions || '';
  return /\[QUICK_PRINT(?::\d+(?:\.\d+)?)?\]/.test(instructions) || instructions.includes('[PRIORITY: QUICK_PRINT]');
};

/**
 * Extracts the payment preference from an order ('PAY_ONLINE' | 'PAY_AT_SHOP').
 * Default is 'PAY_AT_SHOP'.
 */
export const getPaymentPreference = (job) => {
  if (!job) return 'PAY_AT_SHOP';
  if (job.paymentPreference) return job.paymentPreference;
  if (job.printOptions?.paymentPreference) return job.printOptions.paymentPreference;
  const instructions = job.specialInstructions || job.printOptions?.specialInstructions || '';
  if (instructions.includes('[PAY_ONLINE]')) return 'PAY_ONLINE';
  return 'PAY_AT_SHOP';
};

/**
 * Determines if an order is confirmed as Paid.
 */
export const isOrderPaid = (job) => {
  if (!job) return false;
  if (job.paymentStatus !== undefined && job.paymentStatus !== null) {
    return job.paymentStatus === 'PAID';
  }
  if (job.isPaid !== undefined) return Boolean(job.isPaid);

  const instructions = job.specialInstructions || job.printOptions?.specialInstructions || '';
  if (instructions.includes('[PAY_STATUS:PAID]')) return true;
  if (instructions.includes('[PAY_STATUS:UNPAID]')) return false;

  // Legacy fallback: Pay Online had simulated confirmed payment
  if (instructions.includes('[PAY_ONLINE]')) return true;

  return false;
};

/**
 * Removes internal metadata tags from legacy special instructions for user-facing presentation.
 */
export const cleanSpecialInstructions = (instructions) => {
  if (!instructions) return '';
  return instructions
    .replace(/\[QUICK_PRINT(?::\d+(?:\.\d+)?)?\]/g, '')
    .replace(/\[PRIORITY:\s*QUICK_PRINT\]/g, '')
    .replace(/\[PAY_ONLINE\]/g, '')
    .replace(/\[PAY_AT_SHOP\]/g, '')
    .replace(/\[PAY_STATUS:\s*[^\]]+\]/g, '')
    .replace(/\[PAYMENT_PREF:\s*[^\]]+\]/g, '')
    .trim();
};

/**
 * Calculates the base printing cost (page count * copies * rate).
 */
export const calculateBasePrintCost = (files, shop) => {
  if (!files || !Array.isArray(files) || files.length === 0 || !shop?.requirements) {
    return 0;
  }
  return files.reduce((sum, f) => {
    const price = f.colorPrint 
      ? (shop.requirements.pricePerPageColor || 10) 
      : (shop.requirements.pricePerPageBW || 2);
    const pages = f.pageCount || 1;
    const copies = f.copies || 1;
    return sum + (pages * price * copies);
  }, 0);
};

/**
 * Returns the order total from the backend native calculation.
 * Falls back gracefully for legacy records if needed.
 */
export const calculateOrderTotal = (job, shop) => {
  if (!job) return 0;
  const rawCost = typeof job.estimatedCost === 'number' 
    ? job.estimatedCost 
    : parseFloat(job.estimatedCost) || 0;

  // If backend natively stored the estimated cost and it's positive, return directly
  if (rawCost > 0) {
    // Check if it was an old legacy record without priority fee included:
    const isQP = isQuickPrintJob(job);
    if (isQP && job.files && Array.isArray(job.files) && job.files.length > 0 && shop?.requirements) {
      const baseCost = calculateBasePrintCost(job.files, shop);
      const fee = getQuickPrintFee(shop, job);
      if (Math.abs(rawCost - baseCost) < 0.5) {
        return baseCost + fee;
      }
    }
    return rawCost;
  }

  return rawCost;
};
