import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// API Retry Utility
type FetchFunction = () => Promise<Response>;

interface RetryOptions {
  maxAttempts?: number;
  delayMs?: number;
  backoffMultiplier?: number;
  retryOn?: (response: Response | null, error: Error | null) => boolean;
}

const defaultRetryOn = (response: Response | null, error: Error | null): boolean => {
  if (error) return true; // Network errors
  if (!response) return false;
  return response.status >= 500; // Server errors only
};

export async function fetchWithRetry(
  fetchFn: FetchFunction,
  options: RetryOptions = {}
): Promise<Response> {
  const {
    maxAttempts = 3,
    delayMs = 1000,
    backoffMultiplier = 2,
    retryOn = defaultRetryOn
  } = options;

  let lastError: Error | null = null;
  let lastResponse: Response | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetchFn();
      
      if (!retryOn(response, null)) {
        return response;
      }

      lastResponse = response;

      if (attempt < maxAttempts) {
        const delay = delayMs * Math.pow(backoffMultiplier, attempt - 1);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    } catch (error) {
      lastError = error as Error;

      if (!retryOn(null, lastError) || attempt === maxAttempts) {
        throw error;
      }

      const delay = delayMs * Math.pow(backoffMultiplier, attempt - 1);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }

  if (lastResponse) {
    return lastResponse;
  }

  throw lastError || new Error('Max retry attempts reached');
}

// Currency formatting utility
export function formatCurrency(amount: number, currency: string = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(amount);
}

// Returns the URL only when it is a data:, blob: or https: URL; anything else
// (javascript:, vbscript:, relative paths) yields null so it is never navigated to.
export function safeAttachmentUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (/^(data|blob):/i.test(trimmed)) return trimmed;
  try {
    return new URL(trimmed).protocol === 'https:' ? trimmed : null;
  } catch {
    return null;
  }
}

// Downloads a chat or file attachment without letting it run script in this origin.
export function downloadAttachment(url: unknown, fileName: string): boolean {
  const safe = safeAttachmentUrl(url);
  if (!safe) return false;
  const link = document.createElement('a');
  link.href = safe;
  link.download = fileName;
  link.rel = 'noopener noreferrer';
  link.click();
  return true;
}

// Types that browsers render without running script (no HTML, no SVG).
const VIEWABLE_ATTACHMENT_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf', 'text/plain'
]);

// Opens an attachment in a new tab with no opener reference back to this window.
// Browsers refuse to navigate to data: URLs, so data: is converted to a blob: URL,
// and only for viewable types, since a blob: URL runs in this origin.
export function openAttachment(url: unknown): boolean {
  const safe = safeAttachmentUrl(url);
  if (!safe) return false;
  if (/^data:/i.test(safe)) {
    const match = safe.match(/^data:([^;,]+);base64,(.*)$/i);
    if (!match || !VIEWABLE_ATTACHMENT_TYPES.has(match[1].toLowerCase())) return false;
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const blobUrl = URL.createObjectURL(new Blob([bytes], { type: match[1].toLowerCase() }));
    window.open(blobUrl, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    return true;
  }
  window.open(safe, '_blank', 'noopener,noreferrer');
  return true;
}

export interface BrowserPosition {
  lat: number;
  lng: number;
  accuracy: number;
}

// One high-accuracy fix from the browser. Rejects with a message fit to show the user,
// including when location permission is denied.
export function getBrowserPosition(): Promise<BrowserPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('This browser cannot share your location.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      position => resolve({
        lat: position.coords.latitude,
        lng: position.coords.longitude,
        accuracy: position.coords.accuracy
      }),
      error => {
        const messages: Record<number, string> = {
          1: 'Location permission was denied. Allow location access for this site in your browser settings, then try again.',
          2: 'Your location could not be determined. Check that location services are on, then try again.',
          3: 'Getting your location took too long. Try again.'
        };
        reject(new Error(messages[error.code] || 'Your location could not be determined.'));
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
    );
  });
}
