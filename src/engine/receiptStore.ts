import type { ReceiptAttachment } from '../types/ledger';

const BLOB_DB_NAME = 'expend_receipt_blobs_v1';
const BLOB_STORE = 'blobs';

function openBlobDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      resolve(null);
      return;
    }
    try {
      const req = window.indexedDB.open(BLOB_DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(BLOB_STORE)) {
          req.result.createObjectStore(BLOB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Compresses an attached bill photo on-device to <=1440px WebP/JPEG (~120–200 KB)
 * and stores it strictly locally in IndexedDB (zero OCR, zero Cloud Storage cost).
 */
export async function compressAndSaveReceiptPhoto(file: File): Promise<ReceiptAttachment | null> {
  try {
    const imgUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = imgUrl;
    });
    URL.revokeObjectURL(imgUrl);

    const maxEdge = 1440;
    const scale = Math.min(1, maxEdge / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, width, height);

    let mimeType: ReceiptAttachment['mimeType'] = 'image/webp';
    let blob: Blob | null = await new Promise((resolve) =>
      canvas.toBlob(resolve, 'image/webp', 0.78),
    );
    if (!blob) {
      mimeType = 'image/jpeg';
      blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
    }
    if (!blob) return null;

    const id = `rcp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const storageKey = `blob_${id}`;
    const db = await openBlobDb();
    if (!db) return null;

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(BLOB_STORE, 'readwrite');
      tx.objectStore(BLOB_STORE).put(blob, storageKey);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });

    return { id, storageKey, mimeType, width, height, sizeBytes: blob.size };
  } catch {
    return null;
  }
}

export async function loadReceiptPhotoUrl(storageKey: string): Promise<string | null> {
  const db = await openBlobDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(BLOB_STORE, 'readonly');
      const req = tx.objectStore(BLOB_STORE).get(storageKey);
      req.onsuccess = () => {
        db.close();
        const blob = req.result as Blob | undefined;
        resolve(blob ? URL.createObjectURL(blob) : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function deleteReceiptPhoto(storageKey: string): Promise<void> {
  const db = await openBlobDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(BLOB_STORE, 'readwrite');
      tx.objectStore(BLOB_STORE).delete(storageKey);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    db.close();
  }
}
